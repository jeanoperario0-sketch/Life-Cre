<?php

namespace App\Domain\Planner\Models;

use App\Domain\Shared\Models\OwnedModel;

/**
 * FR-PLAN-004. Timed events store UTC instants plus the zone their wall time belongs to, so a weekly 09:00
 * event stays at 09:00 across daylight-saving changes. All-day events store local dates only.
 */
final class Event extends OwnedModel
{
    protected $table = 'events';

    public const RECURRENCES = ['none', 'daily', 'weekly', 'monthly'];

    protected $fillable = ['title', 'is_all_day', 'starts_at', 'ends_at', 'start_date', 'end_date', 'time_zone', 'recurrence', 'recurrence_until', 'previous_event_id'];

    protected $attributes = ['recurrence' => 'none', 'is_all_day' => false];

    protected function casts(): array
    {
        return [
            'is_all_day' => 'boolean',
            'starts_at' => 'immutable_datetime',
            'ends_at' => 'immutable_datetime',
            'start_date' => 'date:Y-m-d',
            'end_date' => 'date:Y-m-d',
            'recurrence_until' => 'date:Y-m-d',
            'version' => 'integer',
        ];
    }
}
