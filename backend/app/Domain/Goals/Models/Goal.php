<?php

namespace App\Domain\Goals\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-GOAL-001, 002, 004. Progress is computed, never stored (ERD §1.7). */
final class Goal extends OwnedModel
{
    protected $table = 'goals';

    public const STATUSES = ['active', 'completed', 'abandoned', 'archived'];

    protected $fillable = ['title', 'description', 'life_area', 'target_date', 'progress_method', 'target_value', 'current_value', 'unit', 'status', 'completed_at'];

    protected $attributes = ['status' => 'active'];

    protected function casts(): array
    {
        return ['target_date' => 'date:Y-m-d', 'completed_at' => 'immutable_datetime', 'version' => 'integer'];
    }
}
