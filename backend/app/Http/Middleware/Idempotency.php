<?php

namespace App\Http\Middleware;

use App\Domain\Shared\Crypto\DataCipher;
use App\Domain\Shared\Errors\ApiException;
use Closure;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Optional `Idempotency-Key` on create requests (NFR-REL-002, ADR-0005).
 * Keys and replayable responses live in PostgreSQL, so a Redis outage cannot cause duplicates.
 */
final class Idempotency
{
    public function handle(Request $request, Closure $next): Response
    {
        $key = $request->headers->get('Idempotency-Key');
        $user = $request->user();
        if ($key === null || $user === null || $request->method() !== 'POST') {
            return $next($request);
        }
        if (strlen($key) < 8 || strlen($key) > 255) {
            throw ApiException::field('validation_failed', 'idempotency_key', 'Idempotency-Key must be 8 to 255 characters.');
        }

        $hash = hash('sha256', $request->method().' '.$request->path().' '.$request->getContent());

        try {
            // Savepoint: a duplicate-key error must not abort an outer transaction.
            DB::transaction(fn () => DB::table('idempotency_keys')->insert([
                'owner_id' => $user->id,
                'key' => $key,
                'request_hash' => $hash,
                'status' => 'processing',
                'created_at' => now(),
            ]));
        } catch (QueryException $e) {
            if ($e->getCode() !== '23505') {
                throw $e;
            }
            $existing = DB::table('idempotency_keys')->where(['owner_id' => $user->id, 'key' => $key])->first();
            if ($existing->request_hash !== $hash) {
                throw new ApiException('idempotency_key_reused', 'This Idempotency-Key was already used for a different request.', 409);
            }
            if ($existing->status === 'processing') {
                throw new ApiException('request_in_progress', 'The same request is still being processed. Try again in a moment.', 409);
            }

            // Stored encrypted (a JSON string); rows written before Phase 09 hold plain JSON until they expire (P-35).
            $stored = json_decode($existing->response_body ?? 'null', true);
            $body = is_string($stored) ? app(DataCipher::class)->decrypt($stored, 'idempotency_keys.response_body') : (string) json_encode($stored);

            return new JsonResponse(json_decode($body, true), $existing->response_code);
        }

        try {
            $response = $next($request);
        } catch (\Throwable $e) {
            DB::table('idempotency_keys')->where(['owner_id' => $user->id, 'key' => $key])->delete();
            throw $e;
        }

        // Only successful results are replayed; failures may be retried with the same key.
        if ($response->getStatusCode() < 200 || $response->getStatusCode() >= 300) {
            DB::table('idempotency_keys')->where(['owner_id' => $user->id, 'key' => $key])->delete();
        } else {
            DB::table('idempotency_keys')->where(['owner_id' => $user->id, 'key' => $key])->update([
                'status' => 'done',
                'response_code' => $response->getStatusCode(),
                // Encrypted: replayed bodies can hold journal or finance text (ADR-0008).
                'response_body' => $response instanceof JsonResponse
                    ? json_encode(app(DataCipher::class)->encrypt((string) $response->getContent(), 'idempotency_keys.response_body'))
                    : null,
            ]);
        }

        return $response;
    }
}
