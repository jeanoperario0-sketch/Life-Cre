<?php

namespace App\Domain\PhysicalCare;

use App\Domain\Notifications\Reminders\ReminderSource;
use App\Domain\PhysicalCare\Actions\ManageCareRoutines;
use App\Domain\PhysicalCare\Models\CareRoutine;

/** Routine reminders (FR-NOT-002 R2). Skipped when every step for that day is already checked. */
final class CareRoutineReminderSource implements ReminderSource
{
    public function __construct(private readonly ManageCareRoutines $routines) {}

    public function sourceType(): string
    {
        return 'care_routine';
    }

    public function category(): string
    {
        return 'routine_reminder';
    }

    public function module(): string
    {
        return 'self_care';
    }

    public function messageKey(): string
    {
        return 'routine_reminder.due';
    }

    public function link(string $sourceId): string
    {
        return '/self-care';
    }

    public function isActive(string $sourceId): bool
    {
        return CareRoutine::query()->whereKey($sourceId)->whereNull('archived_at')->exists();
    }

    public function isSatisfied(string $sourceId, string $localDate, string $timeZone): bool
    {
        $routine = CareRoutine::query()->find($sourceId);
        if ($routine === null) {
            return true;
        }
        $day = $this->routines->day($routine, $localDate, $timeZone);

        return $day['total'] > 0 && $day['checked_count'] === $day['total'];
    }
}
