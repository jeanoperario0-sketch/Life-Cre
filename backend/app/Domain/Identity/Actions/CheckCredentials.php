<?php

namespace App\Domain\Identity\Actions;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Models\User;
use App\Domain\Shared\Errors\ApiException;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Email + password check shared by web sign-in and native token issue (FR-CORE-003).
 * Unknown email and wrong password produce the same error and similar timing.
 */
final class CheckCredentials
{
    private static ?string $dummyHash = null;

    public function __construct(private readonly SecurityEventRecorder $audit) {}

    public function __invoke(string $email, #[\SensitiveParameter] string $password): User
    {
        /** @var User|null $user */
        $user = User::query()->whereRaw('lower(email) = ?', [Str::lower($email)])->first();
        // Hash a throwaway value when the email is unknown so both paths cost the same.
        self::$dummyHash ??= Hash::make(Str::random(40));
        $valid = Hash::check($password, $user?->password ?? self::$dummyHash) && $user !== null;

        // Disabled accounts and accounts already erased fail exactly like bad credentials.
        if (! $valid || $user->state === 'disabled') {
            $this->audit->member('sign_in_failed', $user?->id);
            throw ApiException::field('validation_failed', 'email', 'These credentials do not match our records.');
        }

        return $user;
    }
}
