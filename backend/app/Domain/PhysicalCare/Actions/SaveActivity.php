<?php

namespace App\Domain\PhysicalCare\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\PhysicalCare\Models\Activity;
use App\Domain\PhysicalCare\Models\ActivityType;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;

/**
 * FR-PHY-003 / US-023. The entry belongs to the local date of its start time (ADR-0006);
 * backfill window P-07 applies. No calories or health interpretation are derived.
 */
final class SaveActivity
{
    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): Activity
    {
        $activity = new Activity;
        $activity->fill($this->attributes($user, $input))->save();

        return $activity->load('customType');
    }

    /** @param array<string, mixed> $input */
    public function update(User $user, Activity $activity, array $input, int $version): Activity
    {
        return $activity->updateVersioned($this->attributes($user, $input), $version)->load('customType');
    }

    /** @return array<string, mixed> */
    private function attributes(User $user, array $input): array
    {
        $typeCode = $input['type_code'] ?? null;
        $customId = $input['custom_type_id'] ?? null;
        if (($typeCode === null) === ($customId === null)) {
            throw ApiException::field('validation_failed', 'type_code', 'Choose one activity type.');
        }
        if ($customId !== null && ! ActivityType::query()->whereKey($customId)->exists()) {
            throw ApiException::field('validation_failed', 'custom_type_id', "We couldn't find that activity type.");
        }

        $started = CarbonImmutable::parse($input['started_at'])->utc();
        if ($started->isAfter(CarbonImmutable::now()->addMinutes(5))) {
            throw ApiException::field('future_date', 'started_at', "You can't log an activity that hasn't started yet.");
        }

        return [
            'type_code' => $typeCode,
            'custom_type_id' => $customId,
            'started_at' => $started,
            'local_date' => LocalDate::forLog(LocalDate::of($started, $user->time_zone), $user->time_zone, 'started_at'),
            'duration_minutes' => (int) $input['duration_minutes'],
            'distance_m' => isset($input['distance_m']) ? (int) $input['distance_m'] : null,
            'intensity' => $input['intensity'],
            'note' => $input['note'] ?? null,
        ];
    }
}
