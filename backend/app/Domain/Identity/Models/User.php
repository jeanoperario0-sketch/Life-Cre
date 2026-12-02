<?php

namespace App\Domain\Identity\Models;

use App\Domain\Identity\Notifications\ResetPasswordLink;
use App\Domain\Identity\Notifications\VerifyEmailAddress;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\RoutesNotifications;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;

/**
 * Account root (ERD §5.2). The account IS the owner, so it has no owner scope;
 * other accounts are never reachable through any endpoint (only /me).
 *
 * @property string $id
 * @property string $email
 * @property string $display_name
 * @property string $state
 * @property string $time_zone
 * @property string $locale
 * @property string $currency
 * @property int $week_start
 * @property string $theme
 * @property string $units
 * @property int $version
 */
class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasUuids, RoutesNotifications;

    // Only mail routing: in-app notifications use our own table (ERD §5.4).
    use \Illuminate\Auth\MustVerifyEmail;

    /** No remember-me (ADR-0017). */
    protected $rememberTokenName = '';

    /** @var list<string> */
    /** Column defaults, so a just-created model reads the same as a fetched one. */
    protected $attributes = ['show_streaks' => true];

    protected $fillable = ['email', 'password', 'display_name', 'time_zone', 'locale', 'currency', 'week_start', 'theme', 'units', 'show_streaks'];

    /** @var list<string> */
    protected $hidden = ['password', 'two_factor_secret', 'two_factor_recovery_codes'];

    public function newUniqueId(): string
    {
        return (string) Str::uuid7();
    }

    protected static function newFactory(): UserFactory
    {
        return UserFactory::new();
    }

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'immutable_datetime',
            'two_factor_confirmed_at' => 'immutable_datetime',
            'password_changed_at' => 'immutable_datetime',
            'last_sign_in_at' => 'immutable_datetime',
            'password' => 'hashed',
            'two_factor_secret' => 'encrypted',
            'two_factor_recovery_codes' => 'array',
            'week_start' => 'integer',
            'show_streaks' => 'boolean',
            'version' => 'integer',
        ];
    }

    public function hasTwoFactorEnabled(): bool
    {
        return $this->two_factor_secret !== null && $this->two_factor_confirmed_at !== null;
    }

    public function markEmailAsVerified(): bool
    {
        return $this->forceFill([
            'email_verified_at' => $this->freshTimestamp(),
            'state' => $this->state === 'pending_verification' ? 'active' : $this->state,
        ])->save();
    }

    public function sendEmailVerificationNotification(): void
    {
        $this->notify(new VerifyEmailAddress);
    }

    public function sendPasswordResetNotification(#[\SensitiveParameter] $token): void
    {
        $this->notify(new ResetPasswordLink($token));
    }

    /** @return list<string> */
    public function visibleModules(): array
    {
        $all = ['self_care', 'habits', 'journal', 'money'];
        $hidden = DB::table('user_module_settings')
            ->where('owner_id', $this->id)
            ->where('is_visible', false)
            ->pluck('module')
            ->all();

        return array_values(array_diff($all, $hidden));
    }
}
