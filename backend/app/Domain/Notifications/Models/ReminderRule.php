<?php

namespace App\Domain\Notifications\Models;

use App\Domain\Shared\Models\OwnedModel;

/** ADR-0009 reminder rule; `fire_on` makes it one-time (ADR-0018). `time_zone` and `next_fire_at` are derived from the profile (ERD §1.7). */
final class ReminderRule extends OwnedModel
{
    protected $table = 'reminder_rules';

    protected $fillable = ['source_type', 'source_id', 'local_time', 'weekdays', 'time_zone', 'is_enabled', 'next_fire_at', 'fire_on'];

    protected function casts(): array
    {
        return ['weekdays' => 'integer', 'is_enabled' => 'boolean', 'next_fire_at' => 'immutable_datetime', 'fire_on' => 'date:Y-m-d', 'version' => 'integer'];
    }
}
