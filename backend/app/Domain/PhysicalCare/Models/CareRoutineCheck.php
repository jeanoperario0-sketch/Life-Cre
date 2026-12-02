<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/** A step checked on a local date. Append-only; unchecking deletes the row. */
final class CareRoutineCheck extends OwnedModel
{
    protected $table = 'care_routine_checks';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['step_id', 'local_date', 'checked_at'];

    protected function casts(): array
    {
        return ['local_date' => 'date:Y-m-d', 'checked_at' => 'immutable_datetime'];
    }
}
