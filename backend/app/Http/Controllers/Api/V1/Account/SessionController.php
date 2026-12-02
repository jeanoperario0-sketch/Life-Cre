<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Actions\RevokeAccess;
use App\Domain\Identity\Models\User;
use App\Domain\Identity\Sessions\HashedDatabaseSessionHandler;
use App\Http\Controllers\Controller;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * FR-CORE-007 / US-008. Web sessions and native tokens of the signed-in account only.
 * Ids exposed: the stored session hash (not usable as a cookie) or "token-<id>".
 */
final class SessionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $currentHash = $this->currentSessionHash($request);
        $currentToken = $user->currentAccessToken();

        $sessions = DB::table('sessions')->where('user_id', $user->id)->orderByDesc('last_activity')->get()
            ->map(fn ($s) => [
                'id' => $s->id,
                'kind' => 'web',
                'device' => self::describe((string) $s->user_agent),
                'location' => 'Unknown',
                'last_active_at' => now()->setTimestamp((int) $s->last_activity)->toIso8601ZuluString(),
                'current' => $s->id === $currentHash,
            ]);
        $tokens = $user->tokens()->orderByDesc('last_used_at')->get()->map(fn (PersonalAccessToken $t) => [
            'id' => 'token-'.$t->id,
            'kind' => 'app',
            'device' => $t->name,
            'location' => 'Unknown',
            'last_active_at' => ($t->last_used_at ?? $t->created_at)->toIso8601ZuluString(),
            'current' => $currentToken instanceof PersonalAccessToken && $currentToken->id === $t->id,
        ]);

        return new JsonResponse(['data' => $sessions->concat($tokens)->values()]);
    }

    public function destroy(Request $request, string $id, SecurityEventRecorder $audit): Response
    {
        /** @var User $user */
        $user = $request->user();
        if (str_starts_with($id, 'token-')) {
            $deleted = $user->tokens()->whereKey((int) substr($id, 6))->delete();
        } else {
            $deleted = $id === $this->currentSessionHash($request) ? 0
                : DB::table('sessions')->where('user_id', $user->id)->where('id', $id)->delete();
        }
        if ($deleted === 0) {
            throw new ModelNotFoundException;
        }
        $audit->member('session_revoked', $user->id);

        return response()->noContent();
    }

    public function destroyOthers(Request $request, RevokeAccess $revoke, SecurityEventRecorder $audit): Response
    {
        /** @var User $user */
        $user = $request->user();
        $token = $user->currentAccessToken();
        $revoke->allExcept(
            $user,
            $token instanceof PersonalAccessToken ? null : $request->session()->getId(),
            $token instanceof PersonalAccessToken ? $token->id : null,
        );
        $audit->member('session_revoked', $user->id, ['scope' => 'others']);

        return response()->noContent();
    }

    private function currentSessionHash(Request $request): ?string
    {
        return $request->hasSession() ? HashedDatabaseSessionHandler::hashId($request->session()->getId()) : null;
    }

    /** Coarse device label from the user agent; no fingerprinting (PB-03). */
    private static function describe(string $ua): string
    {
        $browser = match (true) {
            str_contains($ua, 'Edg/') => 'Edge',
            str_contains($ua, 'Firefox/') => 'Firefox',
            str_contains($ua, 'Chrome/') => 'Chrome',
            str_contains($ua, 'Safari/') => 'Safari',
            default => 'Browser',
        };
        $os = match (true) {
            str_contains($ua, 'Android') => 'Android',
            str_contains($ua, 'iPhone') || str_contains($ua, 'iPad') => 'iOS',
            str_contains($ua, 'Windows') => 'Windows',
            str_contains($ua, 'Mac OS') => 'macOS',
            str_contains($ua, 'Linux') => 'Linux',
            default => 'Unknown device',
        };

        return "{$browser} on {$os}";
    }
}
