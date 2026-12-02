<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Actions\CheckCredentials;
use App\Domain\Identity\Models\User;
use App\Domain\Identity\TwoFactor\TwoFactorService;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\PersonalAccessToken;

/** Web sign-in / out with Sanctum SPA sessions (FR-CORE-003, 004, 008; ADR-0003, ADR-0017). */
final class SessionAuthController extends Controller
{
    public function __construct(
        private readonly CheckCredentials $credentials,
        private readonly TwoFactorService $twoFactor,
        private readonly SecurityEventRecorder $audit,
    ) {}

    public function login(LoginRequest $request): JsonResponse
    {
        $user = ($this->credentials)($request->string('email'), $request->string('password'));

        if ($user->hasTwoFactorEnabled()) {
            $request->session()->put('login.pending_id', $user->id);
            $request->session()->put('login.pending_at', now()->getTimestamp());

            return new JsonResponse(['data' => ['two_factor' => true]]);
        }

        $this->completeLogin($request, $user);

        return new JsonResponse(['data' => ['two_factor' => false]]);
    }

    public function twoFactorChallenge(Request $request): Response
    {
        $data = $request->validate([
            'code' => ['nullable', 'string', 'max:10'],
            'recovery_code' => ['nullable', 'string', 'max:40'],
        ]);
        $pendingId = $request->session()->get('login.pending_id');
        $startedAt = (int) $request->session()->get('login.pending_at', 0);
        $user = $pendingId && now()->getTimestamp() - $startedAt < 300 ? User::query()->find($pendingId) : null;
        if (! $user) {
            throw new ApiException('two_factor_expired', 'Sign in again to continue.', 422);
        }

        $ok = $this->twoFactor->verifySignIn($user, fn () => isset($data['code'])
            ? $this->twoFactor->verifyCode($user->two_factor_secret, $data['code'])
            : (isset($data['recovery_code']) && $this->twoFactor->useRecoveryCode($user, $data['recovery_code'])));
        if (! $ok) {
            $this->audit->member('sign_in_failed', $user->id, ['stage' => 'two_factor']);
            throw ApiException::field('validation_failed', 'code', "That code didn't work. Check your authenticator app and try again.");
        }
        if (isset($data['recovery_code'])) {
            $this->audit->member('recovery_code_used', $user->id);
        }

        $request->session()->forget(['login.pending_id', 'login.pending_at']);
        $this->completeLogin($request, $user);

        return response()->noContent();
    }

    public function logout(Request $request): Response
    {
        $user = $request->user();
        $token = $user?->currentAccessToken();
        if ($token instanceof PersonalAccessToken) {
            $token->delete();
        } else {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
        $this->audit->member('signed_out', $user?->id);

        return response()->noContent();
    }

    private function completeLogin(Request $request, User $user): void
    {
        Auth::guard('web')->login($user);
        $request->session()->regenerate();
        $user->forceFill(['last_sign_in_at' => now()])->save();
        $this->audit->member('sign_in_succeeded', $user->id);
    }
}
