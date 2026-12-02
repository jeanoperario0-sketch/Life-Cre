<?php

namespace App\Domain\Habits\Models;

use App\Domain\Shared\Models\OwnedModel;

/** A scheduled day the member chose to skip; neutral for streaks and rates (ADR-0018). */
final class HabitSkip extends OwnedModel
{
    protected $table = 'habit_skips';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['habit_id', 'local_date'];

    protected function casts(): array
    {
        return ['local_date' => 'date:Y-m-d'];
    }
}
