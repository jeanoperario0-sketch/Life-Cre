<?php

namespace App\Domain\Finance\Models;

use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Money record in the account currency (FR-FIN-001, FR-FIN-003). amount_minor is exact minor units. */
final class Expense extends OwnedModel
{
    protected $table = 'expenses';

    protected $fillable = ['category_id', 'amount_minor', 'currency', 'local_date', 'note'];

    protected function casts(): array
    {
        return ['amount_minor' => 'integer', 'local_date' => 'date:Y-m-d', 'version' => 'integer'];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(FinanceCategory::class, 'category_id');
    }
}
