<?php

namespace App\Domain\Habits;

use App\Domain\Habits\Models\Habit;
use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\ReminderSource;

/** Habit reminders (FR-NOT-002, FR-NOT-007): skipped when the day is done or skipped, or the week is met. */
final class HabitReminderSource implements ReminderSource
{
    public function __construct(private readonly HabitViews $views) {}

    public function sourceType(): string
    {
        return HabitViews::REMINDER_SOURCE;
    }

    public function category(): string
    {
        return 'habit_reminder';
    }

    public function module(): string
    {
        return 'habits';
    }

    public function messageKey(): string
    {
        return 'habit_reminder.generic';
    }

    public function link(string $sourceId): string
    {
        return '/habits';
    }

    public function isActive(string $sourceId): bool
    {
        return Habit::query()->whereKey($sourceId)->whereNull('archived_at')->exists();
    }

    public function isSatisfied(string $sourceId, string $localDate, string $timeZone): bool
    {
        $habit = Habit::query()->find($sourceId);
        $user = $habit ? User::query()->find($habit->owner_id) : null;
        if ($habit === null || $user === null) {
            return true;
        }
        $stats = $this->views->one($user, $habit);
        if (in_array($stats->status($localDate), ['done', 'skipped', 'unscheduled'], true)) {
            return true;
        }
        if (HabitStats::isWeekBased($stats->scheduleOn($localDate))) {
            $week = $stats->week($localDate);

            return $week['done'] >= $week['target'];
        }

        return false;
    }
}
