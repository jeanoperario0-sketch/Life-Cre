<?php

namespace App\Domain\Planner\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-PLAN-001, 005. `recurrence` moves to the next occurrence when a task is completed (08-planning-rules §2). */
final class Task extends OwnedModel
{
    protected $table = 'tasks';

    public const PRIORITIES = ['low', 'medium', 'high'];

    public const RECURRENCES = ['daily', 'weekly', 'monthly'];

    protected $fillable = ['title', 'notes', 'due_date', 'due_time', 'priority', 'status', 'completed_at', 'recurrence'];

    protected $attributes = ['priority' => 'medium', 'status' => 'open'];

    protected function casts(): array
    {
        return ['due_date' => 'date:Y-m-d', 'completed_at' => 'immutable_datetime', 'version' => 'integer'];
    }

    public function dueTime(): ?string
    {
        return $this->due_time === null ? null : substr((string) $this->due_time, 0, 5);
    }
}
