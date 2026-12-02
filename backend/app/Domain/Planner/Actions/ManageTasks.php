<?php

namespace App\Domain\Planner\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\ReminderRules;
use App\Domain\Planner\Models\Task;
use App\Domain\Planner\TaskRecurrence;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * FR-PLAN-001, 005, FR-NOT-002 (ADR-0018). Rules: docs/architecture/08-planning-rules.md §2.
 * A task reminder is one-time, at the due date and time, in-app only.
 */
final class ManageTasks
{
    public const REMINDER_SOURCE = 'task';

    public function __construct(private readonly ReminderRules $reminders) {}

    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): Task
    {
        $this->assertConsistent($input);

        return DB::transaction(function () use ($user, $input) {
            $task = new Task;
            $task->fill($this->attributes($input))->save();
            $this->syncReminder($user, $task, (bool) ($input['reminder'] ?? false));

            return $task;
        });
    }

    /** @param array<string, mixed> $input full representation (PATCH sends every editable field) */
    public function update(User $user, Task $task, array $input, int $version): Task
    {
        $this->assertConsistent($input);

        return DB::transaction(function () use ($user, $task, $input, $version) {
            $task = $task->updateVersioned($this->attributes($input), $version);
            $this->syncReminder($user, $task, (bool) ($input['reminder'] ?? false));

            return $task;
        });
    }

    /**
     * Completing is idempotent. A recurring task hands its recurrence (and reminder) to a new open task on the
     * next due date after today; the finished one stays in history as done.
     *
     * @return array{task: Task, next: ?Task}
     */
    public function complete(User $user, Task $task): array
    {
        return DB::transaction(function () use ($user, $task) {
            $task = Task::query()->whereKey($task->id)->lockForUpdate()->firstOrFail();
            if ($task->status === 'done') {
                return ['task' => $task, 'next' => null];
            }
            $reminder = $this->reminders->onceFor(self::REMINDER_SOURCE, $task->id);
            $next = null;
            if ($task->recurrence !== null) {
                $next = new Task;
                $next->fill([
                    'title' => $task->title,
                    'notes' => $task->notes,
                    'priority' => $task->priority,
                    'due_date' => TaskRecurrence::next($task->due_date->toDateString(), $task->recurrence, LocalDate::today($user->time_zone)),
                    'due_time' => $task->dueTime(),
                    'recurrence' => $task->recurrence,
                ])->save();
                $this->syncReminder($user, $next, $reminder !== null);
            }
            $task->forceFill(['status' => 'done', 'completed_at' => CarbonImmutable::now(), 'recurrence' => null, 'version' => $task->version + 1])->save();
            // Keep the rule (so reopening can restore it) but stop it from firing.
            $this->reminders->reschedule($user, self::REMINDER_SOURCE, $task->id, 127, false);

            return ['task' => $task, 'next' => $next];
        });
    }

    /** Reopening restores a one-time reminder that is still in the future. The next occurrence of a recurring task stays. */
    public function reopen(User $user, Task $task): Task
    {
        return DB::transaction(function () use ($user, $task) {
            if ($task->status === 'open') {
                return $task;
            }
            $task->forceFill(['status' => 'open', 'completed_at' => null, 'version' => $task->version + 1])->save();
            $this->syncReminder($user, $task, $this->reminders->onceFor(self::REMINDER_SOURCE, $task->id) !== null);

            return $task;
        });
    }

    public function delete(Task $task): void
    {
        DB::transaction(function () use ($task) {
            $this->reminders->deleteFor(self::REMINDER_SOURCE, $task->id);
            $task->delete();
        });
    }

    public function hasReminder(Task $task): bool
    {
        return $this->reminders->onceFor(self::REMINDER_SOURCE, $task->id) !== null;
    }

    private function syncReminder(User $user, Task $task, bool $wanted): void
    {
        $wanted = $wanted && $task->due_date !== null && $task->due_time !== null;
        $this->reminders->once($user, self::REMINDER_SOURCE, $task->id, $wanted ? $task->due_date->toDateString() : null, $wanted ? $task->dueTime() : null);
        if ($wanted && $task->status === 'done') {
            $this->reminders->reschedule($user, self::REMINDER_SOURCE, $task->id, 127, false);
        }
    }

    /** @param array<string, mixed> $input */
    private function assertConsistent(array $input): void
    {
        if (! empty($input['due_time']) && empty($input['due_date'])) {
            throw ApiException::field('validation_failed', 'due_time', 'Set a due date before a time.');
        }
        if (! empty($input['recurrence']) && empty($input['due_date'])) {
            throw ApiException::field('validation_failed', 'recurrence', 'Set a due date for a repeating task.');
        }
        if (! empty($input['reminder']) && (empty($input['due_date']) || empty($input['due_time']))) {
            throw ApiException::field('validation_failed', 'reminder', 'Set a due date and time to get a reminder.');
        }
    }

    /** @param array<string, mixed> $input @return array<string, mixed> */
    private function attributes(array $input): array
    {
        $notes = isset($input['notes']) ? trim((string) $input['notes']) : '';

        return [
            'title' => trim((string) $input['title']),
            'notes' => $notes === '' ? null : $notes,
            'due_date' => $input['due_date'] ?? null,
            'due_time' => $input['due_time'] ?? null,
            'priority' => $input['priority'] ?? 'medium',
            'recurrence' => $input['recurrence'] ?? null,
        ];
    }
}
