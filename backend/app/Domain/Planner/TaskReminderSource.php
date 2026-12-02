<?php

namespace App\Domain\Planner;

use App\Domain\Notifications\Reminders\ReminderSource;
use App\Domain\Planner\Actions\ManageTasks;
use App\Domain\Planner\Models\Task;

/** One-time task reminders (ADR-0018): never sent for a task that is done or deleted. */
final class TaskReminderSource implements ReminderSource
{
    public function sourceType(): string
    {
        return ManageTasks::REMINDER_SOURCE;
    }

    public function category(): string
    {
        return 'task_reminder';
    }

    /** The planner lives in the Habits → Plan area (UX 01 §2.1), so hiding that area silences task reminders too. */
    public function module(): string
    {
        return 'habits';
    }

    public function messageKey(): string
    {
        return 'task_reminder.due';
    }

    public function link(string $sourceId): string
    {
        return '/plan';
    }

    public function isActive(string $sourceId): bool
    {
        return Task::query()->whereKey($sourceId)->where('status', 'open')->exists();
    }

    public function isSatisfied(string $sourceId, string $localDate, string $timeZone): bool
    {
        return ! Task::query()->whereKey($sourceId)->where('status', 'open')->exists();
    }
}
