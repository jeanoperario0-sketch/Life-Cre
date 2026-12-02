<?php

namespace App\Domain\PhysicalCare\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\PhysicalCare\Models\Meal;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;

/** FR-PHY-005 / US-025. Local date of the meal time; backfill window P-07. */
final class SaveMeal
{
    /** @param array{meal_type: string, eaten_at: string, description: string} $input */
    public function create(User $user, array $input): Meal
    {
        $meal = new Meal;
        $meal->fill($this->attributes($user, $input))->save();

        return $meal;
    }

    /** @param array{meal_type: string, eaten_at: string, description: string} $input */
    public function update(User $user, Meal $meal, array $input, int $version): Meal
    {
        return $meal->updateVersioned($this->attributes($user, $input), $version);
    }

    /** @return array<string, mixed> */
    private function attributes(User $user, array $input): array
    {
        $at = CarbonImmutable::parse($input['eaten_at'])->utc();
        if ($at->isAfter(CarbonImmutable::now()->addMinutes(5))) {
            throw ApiException::field('future_date', 'eaten_at', "You can't log a meal in the future.");
        }

        return [
            'meal_type' => $input['meal_type'],
            'eaten_at' => $at,
            'local_date' => LocalDate::forLog(LocalDate::of($at, $user->time_zone), $user->time_zone, 'eaten_at'),
            'description' => trim($input['description']),
        ];
    }
}
