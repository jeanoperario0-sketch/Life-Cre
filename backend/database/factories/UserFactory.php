<?php

namespace Database\Factories;

use App\Domain\Identity\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * Fictional accounts only (ERD §9): reserved example.test domain, no real people.
 *
 * @extends Factory<User>
 */
class UserFactory extends Factory
{
    protected $model = User::class;

    /** Shared, documented test password (never used outside local, CI, staging). */
    public const PASSWORD = 'correct-horse-battery';

    public function definition(): array
    {
        return [
            'email' => Str::lower('member-'.Str::random(10)).'@example.test',
            'display_name' => fake()->firstName(),
            'password' => self::PASSWORD,
            'time_zone' => 'Asia/Manila',
            'locale' => 'en-PH',
            'currency' => 'PHP',
            'week_start' => 1,
            'theme' => 'system',
            'units' => 'metric',
        ];
    }

    public function configure(): static
    {
        return $this->afterMaking(function (User $user) {
            $user->forceFill(['state' => 'active', 'email_verified_at' => now()]);
        });
    }

    public function unverified(): static
    {
        return $this->afterMaking(fn (User $user) => $user->forceFill(['state' => 'pending_verification', 'email_verified_at' => null]));
    }

    public function inZone(string $timeZone): static
    {
        return $this->state(['time_zone' => $timeZone]);
    }
}
