<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-PHY-001 water intake entry. Daily totals are computed, never stored (ERD §1.7). */
final class WaterEntry extends OwnedModel
{
    protected $table = 'water_entries';

    protected $fillable = ['amount_ml', 'local_date', 'occurred_at'];

    protected function casts(): array
    {
        return [
            'local_date' => 'date:Y-m-d',
            'occurred_at' => 'immutable_datetime',
            'amount_ml' => 'integer',
            'version' => 'integer',
        ];
    }
}
