<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-PHY-005 meal note. Free text only; no nutrient values are calculated or stored (EX-05). */
final class Meal extends OwnedModel
{
    protected $table = 'meals';

    public const TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];

    protected $fillable = ['meal_type', 'eaten_at', 'local_date', 'description'];

    protected function casts(): array
    {
        return ['eaten_at' => 'immutable_datetime', 'local_date' => 'date:Y-m-d', 'version' => 'integer'];
    }
}
