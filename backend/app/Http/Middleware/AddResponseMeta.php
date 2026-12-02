<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Adds `meta.request_id` to every success envelope (ADR-0007). */
final class AddResponseMeta
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        if ($response instanceof JsonResponse) {
            $payload = $response->getData(true);
            if (is_array($payload) && array_key_exists('data', $payload) && ! array_key_exists('error', $payload)) {
                $payload['meta'] = array_merge(
                    is_array($payload['meta'] ?? null) ? $payload['meta'] : [],
                    ['request_id' => $request->attributes->get('request_id')],
                );
                $response->setData($payload);
            }
        }

        return $response;
    }
}
