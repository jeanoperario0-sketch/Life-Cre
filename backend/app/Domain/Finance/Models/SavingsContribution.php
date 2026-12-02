<?php

namespace App\Domain\Finance\Models;

use App\Domain\Shared\Models\OwnedModel;

/** A positive amount saved toward a goal (FR-FIN-005). */
final class SavingsContribution extends OwnedModel
{
    protected $table = 'savings_contributions';

    protected $fillable = ['savings_goal_id', 'amount_minor', 'currency', 'local_date', 'note'];

    protected function casts(): array
    {
        return ['amount_minor' => 'integer', 'local_date' => 'date:Y-m-d', 'version' => 'integer'];
    }
}
