<?php

namespace App\Domain\Goals\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Ordered, checkable milestone of a goal (FR-GOAL-002). */
final class GoalMilestone extends OwnedModel
{
    protected $table = 'goal_milestones';

    protected $fillable = ['goal_id', 'title', 'position', 'completed_at'];

    protected function casts(): array
    {
        return ['position' => 'integer', 'completed_at' => 'immutable_datetime', 'version' => 'integer'];
    }
}
