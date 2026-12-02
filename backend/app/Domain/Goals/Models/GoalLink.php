<?php

namespace App\Domain\Goals\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-GOAL-003. Links one habit or one task to a goal. Deleting either side removes only the link. */
final class GoalLink extends OwnedModel
{
    protected $table = 'goal_links';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['goal_id', 'habit_id', 'task_id'];
}
