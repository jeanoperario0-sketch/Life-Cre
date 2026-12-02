<?php

namespace App\Domain\Goals;

use App\Domain\Goals\Models\Goal;
use App\Domain\Goals\Models\GoalLink;
use App\Domain\Goals\Models\GoalMilestone;
use App\Domain\Habits\HabitViews;
use App\Domain\Habits\Models\Habit;
use App\Domain\Identity\Models\User;
use App\Domain\Planner\Models\Task;

/** Read model for goals (contract: Goal). Linked habits show their 30-day rate (FR-GOAL-003). */
final class GoalViews
{
    public function __construct(private readonly HabitViews $habits) {}

    /** @return array<string, mixed> */
    public function present(User $user, Goal $goal, bool $withDetail): array
    {
        $milestones = GoalMilestone::query()->where('goal_id', $goal->id)->orderBy('position')->get();
        $done = $milestones->whereNotNull('completed_at')->count();
        $percent = $goal->progress_method === 'numeric'
            ? GoalProgress::numeric($goal->current_value, $goal->target_value)
            : GoalProgress::milestones($done, $milestones->count());

        $out = [
            'id' => $goal->id,
            'title' => $goal->title,
            'description' => $goal->description,
            'life_area' => $goal->life_area,
            'target_date' => $goal->target_date?->toDateString(),
            'progress_method' => $goal->progress_method,
            'target_value' => $goal->target_value === null ? null : (float) $goal->target_value,
            'current_value' => $goal->current_value === null ? null : (float) $goal->current_value,
            'unit' => $goal->unit,
            'status' => $goal->status,
            'completed_at' => $goal->completed_at?->toIso8601ZuluString(),
            'version' => $goal->version,
            'progress' => ['percent' => $percent, 'milestones_done' => $done, 'milestones_total' => $milestones->count()],
            'milestones' => null,
            'links' => null,
        ];
        if (! $withDetail) {
            return $out;
        }

        $out['milestones'] = $milestones->map(fn (GoalMilestone $m) => [
            'id' => $m->id, 'title' => $m->title, 'position' => $m->position,
            'completed_at' => $m->completed_at?->toIso8601ZuluString(), 'version' => $m->version,
        ])->values()->all();

        $links = GoalLink::query()->where('goal_id', $goal->id)->orderBy('created_at')->orderBy('id')->get();
        $habits = Habit::query()->whereIn('id', $links->pluck('habit_id')->filter())->get()->keyBy('id');
        $stats = $this->habits->stats($user, $habits->values());
        $tasks = Task::query()->whereIn('id', $links->pluck('task_id')->filter())->get()->keyBy('id');
        $out['links'] = [
            'habits' => $links->whereNotNull('habit_id')->map(fn (GoalLink $l) => [
                'link_id' => $l->id,
                'id' => $l->habit_id,
                'name' => $habits[$l->habit_id]->name,
                'archived' => $habits[$l->habit_id]->archived_at !== null,
                'rate_30' => $stats[$l->habit_id]->rate(30),
            ])->values()->all(),
            'tasks' => $links->whereNotNull('task_id')->map(fn (GoalLink $l) => [
                'link_id' => $l->id,
                'id' => $l->task_id,
                'title' => $tasks[$l->task_id]->title,
                'status' => $tasks[$l->task_id]->status,
                'due_date' => $tasks[$l->task_id]->due_date?->toDateString(),
            ])->values()->all(),
        ];

        return $out;
    }
}
