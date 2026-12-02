<?php

namespace App\Domain\Habits;

use App\Domain\Habits\Models\Habit;
use App\Domain\Habits\Models\HabitCompletion;
use App\Domain\Habits\Models\HabitSchedule;
use App\Domain\Habits\Models\HabitSkip;
use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\ReminderRules;
use App\Domain\Shared\Time\LocalDate;
use Illuminate\Support\Collection;

/**
 * Read model for habits: loads schedules, completions and skips for many habits in a few queries
 * and computes day status, streaks and rates with HabitStats. Contract: docs/api/openapi.yaml → Habit.
 */
final class HabitViews
{
    public const REMINDER_SOURCE = 'habit';

    public function __construct(private readonly ReminderRules $reminders) {}

    /** @param iterable<Habit> $habits @return array<string, HabitStats> keyed by habit id */
    public function stats(User $user, iterable $habits): array
    {
        $habits = Collection::make($habits);
        $ids = $habits->pluck('id')->all();
        if ($ids === []) {
            return [];
        }
        $schedules = HabitSchedule::query()->whereIn('habit_id', $ids)->orderBy('effective_from')->get()->groupBy('habit_id');
        $completions = HabitCompletion::query()->whereIn('habit_id', $ids)->get(['habit_id', 'local_date', 'count'])->groupBy('habit_id');
        $skips = HabitSkip::query()->whereIn('habit_id', $ids)->get(['habit_id', 'local_date'])->groupBy('habit_id');
        $today = LocalDate::today($user->time_zone);

        $out = [];
        foreach ($habits as $habit) {
            $out[$habit->id] = new HabitStats(
                ($schedules[$habit->id] ?? collect())->map(fn (HabitSchedule $s) => $s->toRule())->all(),
                ($completions[$habit->id] ?? collect())->mapWithKeys(fn ($c) => [$c->local_date->toDateString() => (int) $c->count])->all(),
                ($skips[$habit->id] ?? collect())->mapWithKeys(fn ($s) => [$s->local_date->toDateString() => true])->all(),
                $habit->target(),
                $today,
                (int) $user->week_start,
            );
        }

        return $out;
    }

    public function one(User $user, Habit $habit): HabitStats
    {
        return $this->stats($user, [$habit])[$habit->id];
    }

    /**
     * Presents a list of habits with a fixed number of queries (stats batch + reminder times batch),
     * instead of several queries per habit.
     *
     * @param  iterable<Habit>  $habits
     * @return list<array<string, mixed>>
     */
    public function presentMany(User $user, iterable $habits, ?string $date = null): array
    {
        $habits = Collection::make($habits);
        $stats = $this->stats($user, $habits);
        $times = $this->reminders->timesMany(self::REMINDER_SOURCE, $habits->pluck('id')->all());

        return $habits->map(fn (Habit $h) => $this->present($user, $h, $stats[$h->id], $date, $times[$h->id] ?? []))->values()->all();
    }

    /**
     * @param  list<string>|null  $reminderTimes  pass when already loaded in bulk
     * @return array<string, mixed>
     */
    public function present(User $user, Habit $habit, HabitStats $stats, ?string $date = null, ?array $reminderTimes = null): array
    {
        $date ??= LocalDate::today($user->time_zone);
        $schedule = $stats->scheduleOn(LocalDate::today($user->time_zone)) ?? $stats->scheduleOn($date);
        $streaks = $stats->streaks();
        $weekBased = HabitStats::isWeekBased($schedule);

        return [
            'id' => $habit->id,
            'name' => $habit->name,
            'description' => $habit->description,
            'life_area' => $habit->life_area,
            'completion_type' => $habit->completion_type,
            'daily_target' => $habit->daily_target,
            'position' => $habit->position,
            'archived_at' => $habit->archived_at?->toIso8601ZuluString(),
            'version' => $habit->version,
            'schedule' => [
                'type' => $schedule['type'] ?? 'daily',
                'weekdays' => $schedule && $schedule['type'] === 'weekdays'
                    ? array_values(array_filter(range(1, 7), fn ($d) => ($schedule['mask'] & (1 << ($d - 1))) !== 0))
                    : null,
                'times_per_week' => $schedule['n'] ?? null,
                'effective_from' => $schedule['from'] ?? null,
            ],
            'reminder_times' => $reminderTimes ?? $this->reminders->times(self::REMINDER_SOURCE, $habit->id),
            'day' => ['date' => $date, 'scheduled' => $stats->isScheduled($date), 'status' => $stats->status($date), 'count' => $stats->countOn($date)],
            'week' => $weekBased ? $stats->week($date) : null,
            'recent' => array_map(fn (int $i) => ['date' => $d = HabitStats::addDays($date, -$i), 'status' => $stats->status($d)], range(6, 0)),
            'stats' => [
                'streak_unit' => $streaks['unit'],
                'current_streak' => $user->show_streaks ? $streaks['current'] : null,
                'longest_streak' => $user->show_streaks ? $streaks['longest'] : null,
                'rate_7' => $stats->rate(7),
                'rate_30' => $stats->rate(30),
            ],
        ];
    }
}
