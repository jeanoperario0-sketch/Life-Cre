<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/** A step in a care routine. Removing a step sets `archived_at` so past completion stays true. */
final class CareRoutineStep extends OwnedModel
{
    protected $table = 'care_routine_steps';

    protected $fillable = ['routine_id', 'name', 'position', 'archived_at'];

    protected function casts(): array
    {
        return ['position' => 'integer', 'archived_at' => 'immutable_datetime', 'created_at' => 'immutable_datetime', 'version' => 'integer'];
    }
}
