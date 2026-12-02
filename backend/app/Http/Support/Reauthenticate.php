<?php

namespace App\Http\Support;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Models\User;
use App\Domain\Identity\TwoFactor\TwoFactorService;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

/**
 * Re-authentication for sensitive actions: password change, email change, two-step changes, export, deletion,
 * finance erase (03-cross-cutting-design §1.3). Password always; TOTP code too when two-step is on.
 *
 * Phase 13: failures are limited per account (MAX_FAILURES per DECAY_SECONDS) and audited as `reauth_failed`,
 * so a stolen session cannot guess the password at the general API rate.
 */
final class Reauthenticate
{
    public const MAX_FAILURES = 5;

    public const DECAY_SECONDS = 900;

    public function __construct(
        private readonly TwoFactorService $twoFactor,
        private readonly SecurityEventRecorder $audit,
    ) {}

    public function check(User $user, #[\SensitiveParameter] ?string $password, #[\SensitiveParameter] ?string $code): void
    {
        $key = 'reauth:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, self::MAX_FAILURES)) {
            throw new ThrottleRequestsException('Too many attempts.', null, ['Retry-After' => RateLimiter::availableIn($key)]);
        }

        try {
            if (! is_string($password) || ! Hash::check($password, $user->password)) {
                throw ValidationException::withMessages(['current_password' => 'Your current password is incorrect.']);
            }
            if ($user->hasTwoFactorEnabled() && ! (is_string($code) && $this->twoFactor->verifyCode($user->two_factor_secret, $code))) {
                throw ValidationException::withMessages(['code' => 'Enter the 6-digit code from your authenticator app.']);
            }
        } catch (ValidationException $e) {
            RateLimiter::hit($key, self::DECAY_SECONDS);
            $this->audit->member('reauth_failed', $user->id);
            throw $e;
        }
    }
}
