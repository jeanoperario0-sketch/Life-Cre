<?php

namespace App\Domain\Habits\Models;

use App\Domain\Shared\Models\OwnedModel;

/** A schedule effective from a local date. Append-only; a same-day change replaces that day's row. */
final class HabitSchedule extends OwnedModel
{
    protected $table = 'habit_schedules';

    public const UPDATED_AT = null;

    public const TYPES = ['daily', 'weekdays', 'times_per_week'];

    protected bool $versioned = false;

    protected $fillable = ['habit_id', 'effective_from', 'schedule_type', 'weekdays', 'times_per_week'];

    protected function casts(): array
    {
        return ['effective_from' => 'date:Y-m-d', 'weekdays' => 'integer', 'times_per_week' => 'integer'];
    }

    /** @return array{from: string, type: string, mask: ?int, n: ?int} */
    public function toRule(): array
    {
        return ['from' => $this->effective_from->toDateString(), 'type' => $this->schedule_type, 'mask' => $this->weekdays, 'n' => $this->times_per_week];
    }

    /** Reminder days for this schedule: the mask for `weekdays`, otherwise every day. */
    public function reminderMask(): int
    {
        return $this->schedule_type === 'weekdays' ? (int) $this->weekdays : 127;
    }
}
