<?php

namespace App\Domain\Habits\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-HAB-001, 005, 006. Schedules are versioned rows in `habit_schedules` (FR-HAB-004). */
final class Habit extends OwnedModel
{
    protected $table = 'habits';

    protected $fillable = ['name', 'description', 'life_area', 'completion_type', 'daily_target', 'position', 'archived_at'];

    protected function casts(): array
    {
        return ['daily_target' => 'integer', 'position' => 'integer', 'archived_at' => 'immutable_datetime', 'version' => 'integer'];
    }

    /** Count needed for a day to be done (`check` habits: 1). */
    public function target(): int
    {
        return $this->completion_type === 'count' ? (int) $this->daily_target : 1;
    }
}
