<?php

namespace App\Domain\Identity\TwoFactor;

use App\Domain\Identity\Models\User;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;

/**
 * TOTP two-step sign-in (FR-CORE-008, ADR-0017).
 * Secret: encrypted (must be reversible). Recovery codes: SHA-256 hashes, shown once.
 */
final class TwoFactorService
{
    public const RECOVERY_CODE_COUNT = 8;

    public function __construct(private readonly Google2FA $google2fa) {}

    public function newSecret(): string
    {
        return $this->google2fa->generateSecretKey(32);
    }

    public function otpauthUrl(User $user, string $secret): string
    {
        return $this->google2fa->getQRCodeUrl(config('app.name'), $user->email, $secret);
    }

    /** Phase 13: failed codes per account, across browser and app sign-in, before a cool-down. */
    public const MAX_FAILURES = 10;

    public const FAILURE_DECAY_SECONDS = 900;

    /**
     * Checks a sign-in code for an account and counts failures per account, so rotating sessions or IPs
     * cannot multiply the guesses. Throws 429 once the account has MAX_FAILURES within the decay window.
     */
    public function verifySignIn(User $user, callable $check): bool
    {
        $key = 'two-factor-fail:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, self::MAX_FAILURES)) {
            throw new ThrottleRequestsException('Too many attempts.', null, ['Retry-After' => RateLimiter::availableIn($key)]);
        }
        if ($check()) {
            RateLimiter::clear($key);

            return true;
        }
        RateLimiter::hit($key, self::FAILURE_DECAY_SECONDS);

        return false;
    }

    public function verifyCode(string $secret, #[\SensitiveParameter] string $code): bool
    {
        return preg_match('/^\d{6}$/', $code) === 1 && $this->google2fa->verifyKey($secret, $code, 1) !== false;
    }

    /** @return array{plain: list<string>, hashes: list<string>} */
    public function newRecoveryCodes(): array
    {
        $plain = [];
        for ($i = 0; $i < self::RECOVERY_CODE_COUNT; $i++) {
            $plain[] = Str::lower(Str::random(5).'-'.Str::random(5));
        }

        return ['plain' => $plain, 'hashes' => array_map(self::hash(...), $plain)];
    }

    public static function hash(string $code): string
    {
        return hash('sha256', Str::lower(trim($code)));
    }

    /** Consumes a recovery code if it matches; each code works once. */
    public function useRecoveryCode(User $user, string $code): bool
    {
        $hashes = $user->two_factor_recovery_codes ?? [];
        $candidate = self::hash($code);
        foreach ($hashes as $index => $stored) {
            if (hash_equals($stored, $candidate)) {
                unset($hashes[$index]);
                $user->forceFill(['two_factor_recovery_codes' => array_values($hashes)])->save();

                return true;
            }
        }

        return false;
    }
}
