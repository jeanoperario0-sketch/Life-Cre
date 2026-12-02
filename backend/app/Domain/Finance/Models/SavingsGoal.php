<?php

namespace App\Domain\Finance\Models;

use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** FR-FIN-005. Progress is computed from contributions, never stored. */
final class SavingsGoal extends OwnedModel
{
    protected $table = 'savings_goals';

    protected $fillable = ['name', 'target_amount_minor', 'currency', 'target_date', 'archived_at'];

    protected function casts(): array
    {
        return ['target_amount_minor' => 'integer', 'target_date' => 'date:Y-m-d', 'archived_at' => 'immutable_datetime', 'version' => 'integer'];
    }

    public function contributions(): HasMany
    {
        return $this->hasMany(SavingsContribution::class, 'savings_goal_id');
    }
}
