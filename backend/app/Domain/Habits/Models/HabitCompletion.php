<?php

namespace App\Domain\Habits\Models;

use App\Domain\Shared\Models\OwnedModel;

/** One row per habit per local date (FR-HAB-002). `count` is member input. */
final class HabitCompletion extends OwnedModel
{
    protected $table = 'habit_completions';

    protected $fillable = ['habit_id', 'local_date', 'count', 'completed_at'];

    protected function casts(): array
    {
        return ['local_date' => 'date:Y-m-d', 'count' => 'integer', 'completed_at' => 'immutable_datetime', 'version' => 'integer'];
    }
}
