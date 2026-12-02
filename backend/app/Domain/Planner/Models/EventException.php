<?php

namespace App\Domain\Planner\Models;

use App\Domain\Shared\Models\OwnedModel;

/** "This event" change or cancellation of one occurrence of a recurring event (FR-PLAN-004). */
final class EventException extends OwnedModel
{
    protected $table = 'event_exceptions';

    protected $fillable = ['event_id', 'occurrence_date', 'is_cancelled', 'title', 'starts_at', 'ends_at'];

    protected function casts(): array
    {
        return ['occurrence_date' => 'date:Y-m-d', 'is_cancelled' => 'boolean', 'starts_at' => 'immutable_datetime', 'ends_at' => 'immutable_datetime', 'version' => 'integer'];
    }
}
