<?php

namespace App\Domain\Goals\Actions;

use App\Domain\Goals\Models\Goal;
use App\Domain\Goals\Models\GoalLink;
use App\Domain\Goals\Models\GoalMilestone;
use App\Domain\Habits\Models\Habit;
use App\Domain\Planner\Models\Task;
use App\Domain\Shared\Errors\ApiException;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/** FR-GOAL-001..004 / US-060..062. Rules: docs/architecture/08-planning-rules.md §3. */
final class ManageGoals
{
    /** @param array<string, mixed> $input */
    public function create(array $input): Goal
    {
        return DB::transaction(function () use ($input) {
            $goal = new Goal;
            $goal->fill(['progress_method' => $input['progress_method'], ...$this->attributes($input, $input['progress_method'])])->save();
            foreach (array_values($input['milestones'] ?? []) as $i => $title) {
                (new GoalMilestone)->fill(['goal_id' => $goal->id, 'title' => trim($title), 'position' => $i])->save();
            }

            return $goal;
        });
    }

    /** The progress method is fixed after creation. @param array<string, mixed> $input */
    public function update(Goal $goal, array $input, int $version): Goal
    {
        return $goal->updateVersioned($this->attributes($input, $goal->progress_method), $version);
    }

    /** active ↔ completed / abandoned / archived. Completing stamps completed_at; any other status clears it. */
    public function setStatus(Goal $goal, string $status): Goal
    {
        if ($goal->status === $status) {
            return $goal;
        }
        $goal->forceFill([
            'status' => $status,
            'completed_at' => $status === 'completed' ? CarbonImmutable::now() : null,
            'version' => $goal->version + 1,
        ])->save();

        return $goal;
    }

    /** FR-GOAL-004: linked habits and tasks stay; only link rows go (ON DELETE CASCADE on goal_links.goal_id). */
    public function delete(Goal $goal): void
    {
        $goal->delete();
    }

    public function addMilestone(Goal $goal, string $title): GoalMilestone
    {
        $this->assertMilestones($goal);

        return DB::transaction(function () use ($goal, $title) {
            Goal::query()->whereKey($goal->id)->lockForUpdate()->first();
            $count = GoalMilestone::query()->where('goal_id', $goal->id)->count();
            if ($count >= 50) {
                throw ApiException::field('validation_failed', 'title', 'A goal can have up to 50 milestones.');
            }
            $m = new GoalMilestone;
            $m->fill(['goal_id' => $goal->id, 'title' => trim($title), 'position' => $count])->save();

            return $m;
        });
    }

    public function renameMilestone(GoalMilestone $m, string $title, int $version): GoalMilestone
    {
        return $m->updateVersioned(['title' => trim($title)], $version);
    }

    /** Idempotent: checking a checked milestone keeps its first completion time. */
    public function checkMilestone(GoalMilestone $m, bool $done): GoalMilestone
    {
        if (($m->completed_at !== null) === $done) {
            return $m;
        }
        $m->forceFill(['completed_at' => $done ? CarbonImmutable::now() : null, 'version' => $m->version + 1])->save();

        return $m;
    }

    public function deleteMilestone(GoalMilestone $m): void
    {
        DB::transaction(function () use ($m) {
            $m->delete();
            $this->renumber($m->goal_id, GoalMilestone::query()->where('goal_id', $m->goal_id)->orderBy('position')->pluck('id')->all());
        });
    }

    /** @param list<string> $ids every milestone of the goal exactly once */
    public function reorderMilestones(Goal $goal, array $ids): void
    {
        $current = GoalMilestone::query()->where('goal_id', $goal->id)->pluck('id')->all();
        if (count($ids) !== count(array_unique($ids)) || array_diff($current, $ids) !== [] || array_diff($ids, $current) !== []) {
            throw ApiException::field('invalid_milestone_order', 'milestone_ids', 'Send every milestone of this goal exactly once.');
        }
        DB::transaction(fn () => $this->renumber($goal->id, $ids));
    }

    /**
     * FR-GOAL-003. The habit or task is looked up in the member's own records, so another member's id is a 404
     * (US-061 AC2). Linking twice is harmless.
     */
    public function link(Goal $goal, ?string $habitId, ?string $taskId): GoalLink
    {
        if ($habitId !== null) {
            Habit::query()->findOrFail($habitId);
        } else {
            Task::query()->findOrFail($taskId);
        }
        $existing = GoalLink::query()->where('goal_id', $goal->id)->where('habit_id', $habitId)->where('task_id', $taskId)->first();
        if ($existing) {
            return $existing;
        }
        try {
            $link = new GoalLink;
            $link->fill(['goal_id' => $goal->id, 'habit_id' => $habitId, 'task_id' => $taskId])->save();

            return $link;
        } catch (UniqueConstraintViolationException) {
            return GoalLink::query()->where('goal_id', $goal->id)->where('habit_id', $habitId)->where('task_id', $taskId)->firstOrFail();
        }
    }

    /** @param list<string> $ids */
    private function renumber(string $goalId, array $ids): void
    {
        // UNIQUE (goal_id, position) is DEFERRABLE INITIALLY DEFERRED, so positions can swap inside the transaction.
        foreach ($ids as $i => $id) {
            GoalMilestone::query()->whereKey($id)->where('goal_id', $goalId)->update(['position' => $i, 'updated_at' => now()]);
        }
    }

    private function assertMilestones(Goal $goal): void
    {
        if ($goal->progress_method !== 'milestones') {
            throw new ApiException('not_milestone_goal', 'This goal tracks a number, not milestones.', 409);
        }
    }

    /** @param array<string, mixed> $input @return array<string, mixed> */
    private function attributes(array $input, string $method): array
    {
        $clean = fn (?string $v) => ($v = $v === null ? null : trim($v)) === '' ? null : $v;
        $numeric = $method === 'numeric';

        return [
            'title' => trim((string) $input['title']),
            'description' => $clean($input['description'] ?? null),
            'life_area' => $clean($input['life_area'] ?? null),
            'target_date' => $input['target_date'] ?? null,
            'target_value' => $numeric ? $input['target_value'] : null,
            'current_value' => $numeric ? ($input['current_value'] ?? 0) : null,
            'unit' => $numeric ? trim((string) $input['unit']) : null,
        ];
    }
}
