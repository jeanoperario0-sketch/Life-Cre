<?php

namespace App\Domain\Finance\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-FIN-004. A row applies from effective_from_month until a later row for the same category. Null category = overall. */
final class Budget extends OwnedModel
{
    protected $table = 'budgets';

    protected $fillable = ['category_id', 'effective_from_month', 'amount_minor', 'currency'];

    protected function casts(): array
    {
        return ['amount_minor' => 'integer', 'effective_from_month' => 'date:Y-m-d', 'version' => 'integer'];
    }
}
