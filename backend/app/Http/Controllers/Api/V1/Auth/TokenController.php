<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Actions\CheckCredentials;
use App\Domain\Identity\TwoFactor\TwoFactorService;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Native apps (R3, ADR-0003): one hashed, revocable token per device. Two-step code in the same request.
 * Lifetime: lifeos.native_token_days (OQ-22, proposed).
 */
final class TokenController extends Controller
{
    public function store(Request $request, CheckCredentials $credentials, TwoFactorService $twoFactor, SecurityEventRecorder $audit): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'string', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:128'],
            'device_name' => ['required', 'string', 'max:120'],
            'code' => ['nullable', 'string', 'max:10'],
        ]);
        $user = $credentials($data['email'], $data['password']);
        if ($user->hasTwoFactorEnabled() && ! $twoFactor->verifySignIn($user, fn () => $twoFactor->verifyCode($user->two_factor_secret, (string) ($data['code'] ?? '')))) {
            $audit->member('sign_in_failed', $user->id, ['stage' => 'two_factor']);
            throw ApiException::field('validation_failed', 'code', 'Enter the 6-digit code from your authenticator app.');
        }

        $expiresAt = now()->addDays((int) config('lifeos.native_token_days'));
        $token = $user->createToken($data['device_name'], ['*'], $expiresAt);
        $user->forceFill(['last_sign_in_at' => now()])->save();
        $audit->member('token_created', $user->id, ['token_id' => $token->accessToken->id]);

        return new JsonResponse(['data' => [
            'token' => $token->plainTextToken,
            'expires_at' => $expiresAt->toIso8601ZuluString(),
        ]], 201);
    }
}
