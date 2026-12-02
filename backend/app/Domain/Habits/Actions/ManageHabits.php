<?php

namespace App\Domain\Habits\Actions;

use App\Domain\Habits\HabitStats;
use App\Domain\Habits\HabitViews;
use App\Domain\Habits\Models\Habit;
use App\Domain\Habits\Models\HabitCompletion;
use App\Domain\Habits\Models\HabitSchedule;
use App\Domain\Habits\Models\HabitSkip;
use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\ReminderRules;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * FR-HAB-001..006, ADR-0018. Rules: docs/architecture/08-planning-rules.md §1.
 * Day writes lock the habit row so a completion and a skip can never land on the same day.
 */
final class ManageHabits
{
    public function __construct(private readonly ReminderRules $reminders) {}

    /** @param array{name: string, description?: ?string, life_area?: ?string, completion_type: string, daily_target?: ?int, schedule: array} $input */
    public function create(User $user, array $input): Habit
    {
        return DB::transaction(function () use ($user, $input) {
            $last = Habit::query()->whereNull('archived_at')->max('position');
            $habit = new Habit;
            $habit->fill([
                'name' => trim($input['name']),
                'description' => self::clean($input['description'] ?? null),
                'life_area' => self::clean($input['life_area'] ?? null),
                'completion_type' => $input['completion_type'],
                'daily_target' => $input['completion_type'] === 'count' ? (int) $input['daily_target'] : null,
                'position' => $last === null ? 0 : (int) $last + 1,
            ])->save();
            $this->writeSchedule($habit, $input['schedule'], LocalDate::today($user->time_zone));

            return $habit;
        });
    }

    /** Name, description, life area and (count habits) target. Completion type is fixed after creation. */
    public function update(Habit $habit, array $input, int $version): Habit
    {
        $this->assertActive($habit);
        $attributes = [
            'name' => trim($input['name']),
            'description' => self::clean($input['description'] ?? null),
            'life_area' => self::clean($input['life_area'] ?? null),
        ];
        if ($habit->completion_type === 'count' && isset($input['daily_target'])) {
            $attributes['daily_target'] = (int) $input['daily_target'];
        }

        return $habit->updateVersioned($attributes, $version);
    }

    /** FR-HAB-004: applies from today; a second change today replaces today's row. */
    public function changeSchedule(User $user, Habit $habit, array $schedule): void
    {
        $this->assertActive($habit);
        DB::transaction(function () use ($user, $habit, $schedule) {
            $row = $this->writeSchedule($habit, $schedule, LocalDate::today($user->time_zone));
            $this->reminders->reschedule($user, HabitViews::REMINDER_SOURCE, $habit->id, $row->reminderMask(), true);
        });
    }

    public function archive(User $user, Habit $habit): void
    {
        if ($habit->archived_at !== null) {
            return;
        }
        DB::transaction(function () use ($user, $habit) {
            $habit->forceFill(['archived_at' => CarbonImmutable::now()])->save();
            $this->reminders->reschedule($user, HabitViews::REMINDER_SOURCE, $habit->id, $this->currentSchedule($habit)->reminderMask(), false);
        });
    }

    public function restore(User $user, Habit $habit): void
    {
        if ($habit->archived_at === null) {
            return;
        }
        DB::transaction(function () use ($user, $habit) {
            $last = Habit::query()->whereNull('archived_at')->max('position');
            $habit->forceFill(['archived_at' => null, 'position' => $last === null ? 0 : (int) $last + 1])->save();
            $this->reminders->reschedule($user, HabitViews::REMINDER_SOURCE, $habit->id, $this->currentSchedule($habit)->reminderMask(), true);
        });
    }

    /** Permanent (FR-HAB-005): schedules, completions, skips and goal links cascade; reminder rules removed here. */
    public function delete(Habit $habit): void
    {
        DB::transaction(function () use ($habit) {
            $this->reminders->deleteFor(HabitViews::REMINDER_SOURCE, $habit->id);
            $habit->delete();
        });
    }

    /** FR-HAB-006. @param list<string> $ids every active habit exactly once */
    public function reorder(array $ids): void
    {
        $active = Habit::query()->whereNull('archived_at')->pluck('id')->all();
        if (count($ids) !== count(array_unique($ids)) || array_diff($active, $ids) !== [] || array_diff($ids, $active) !== []) {
            throw ApiException::field('invalid_habit_order', 'habit_ids', 'Send every active habit exactly once.');
        }
        DB::transaction(function () use ($ids) {
            foreach ($ids as $i => $id) {
                Habit::query()->whereKey($id)->update(['position' => $i, 'updated_at' => now()]);
            }
        });
    }

    /** @param list<string> $times */
    public function setReminders(User $user, Habit $habit, array $times): void
    {
        $this->assertActive($habit);
        $this->reminders->replace($user, HabitViews::REMINDER_SOURCE, $habit->id, $times, $this->currentSchedule($habit)->reminderMask());
    }

    /** FR-HAB-002: sets the day's count (idempotent). Completing a skipped day removes the skip. */
    public function complete(User $user, Habit $habit, string $localDate, ?int $count): string
    {
        $count ??= 1;
        if ($habit->completion_type === 'check' && $count !== 1) {
            throw ApiException::field('validation_failed', 'count', 'A check habit is either done or not.');
        }

        return DB::transaction(function () use ($user, $habit, $localDate, $count) {
            $date = $this->lockDay($user, $habit, $localDate);
            HabitSkip::query()->where('habit_id', $habit->id)->where('local_date', $date)->delete();
            $row = HabitCompletion::query()->where('habit_id', $habit->id)->where('local_date', $date)->first();
            if ($row === null) {
                (new HabitCompletion)->fill(['habit_id' => $habit->id, 'local_date' => $date, 'count' => $count, 'completed_at' => CarbonImmutable::now()])->save();
            } elseif ($row->count !== $count) {
                $row->updateVersioned(['count' => $count, 'completed_at' => CarbonImmutable::now()], $row->version);
            }

            return $date;
        });
    }

    public function uncomplete(User $user, Habit $habit, string $localDate): string
    {
        return DB::transaction(function () use ($user, $habit, $localDate) {
            $date = $this->lockDay($user, $habit, $localDate);
            HabitCompletion::query()->where('habit_id', $habit->id)->where('local_date', $date)->delete();

            return $date;
        });
    }

    /** ADR-0018: neutral skip, scheduled days of day-based habits only, never on a day with a completion. */
    public function skip(User $user, Habit $habit, string $localDate): string
    {
        return DB::transaction(function () use ($user, $habit, $localDate) {
            $date = $this->lockDay($user, $habit, $localDate);
            $stats = app(HabitViews::class)->one($user, $habit);
            if (HabitStats::isWeekBased($stats->scheduleOn($date))) {
                throw new ApiException('skip_not_supported', 'Habits planned a number of times per week have no fixed days to skip.', 422);
            }
            if (! $stats->isScheduled($date)) {
                throw ApiException::field('not_scheduled', 'local_date', "This habit isn't planned for that day.");
            }
            if (HabitCompletion::query()->where('habit_id', $habit->id)->where('local_date', $date)->exists()) {
                throw new ApiException('habit_day_completed', 'This day already has a completion. Undo it first to skip the day.', 409);
            }
            HabitSkip::query()->firstOrCreate(['habit_id' => $habit->id, 'local_date' => $date]);

            return $date;
        });
    }

    public function unskip(User $user, Habit $habit, string $localDate): string
    {
        return DB::transaction(function () use ($user, $habit, $localDate) {
            $date = $this->lockDay($user, $habit, $localDate);
            HabitSkip::query()->where('habit_id', $habit->id)->where('local_date', $date)->delete();

            return $date;
        });
    }

    public function currentSchedule(Habit $habit): HabitSchedule
    {
        return HabitSchedule::query()->where('habit_id', $habit->id)->orderByDesc('effective_from')->firstOrFail();
    }

    /** Validates the date (P-07, habit start) and locks the habit row for this day write. */
    private function lockDay(User $user, Habit $habit, string $localDate): string
    {
        $this->assertActive($habit);
        $date = LocalDate::forLog($localDate, $user->time_zone, 'local_date');
        Habit::query()->whereKey($habit->id)->lockForUpdate()->first();
        $start = HabitSchedule::query()->where('habit_id', $habit->id)->min('effective_from');
        if ($start !== null && $date < substr((string) $start, 0, 10)) {
            throw ApiException::field('before_habit_start', 'local_date', 'This habit started after that day.');
        }

        return $date;
    }

    /** @param array{type: string, weekdays?: ?list<int>, times_per_week?: ?int} $schedule */
    private function writeSchedule(Habit $habit, array $schedule, string $from): HabitSchedule
    {
        HabitSchedule::query()->where('habit_id', $habit->id)->where('effective_from', $from)->delete();
        $row = new HabitSchedule;
        $row->fill([
            'habit_id' => $habit->id,
            'effective_from' => $from,
            'schedule_type' => $schedule['type'],
            'weekdays' => $schedule['type'] === 'weekdays'
                ? array_reduce(array_unique($schedule['weekdays']), fn (int $m, int $d) => $m | (1 << ($d - 1)), 0)
                : null,
            'times_per_week' => $schedule['type'] === 'times_per_week' ? (int) $schedule['times_per_week'] : null,
        ])->save();

        return $row;
    }

    private function assertActive(Habit $habit): void
    {
        if ($habit->archived_at !== null) {
            throw new ApiException('habit_archived', 'This habit is archived. Restore it to make changes.', 409);
        }
    }

    private static function clean(?string $value): ?string
    {
        $value = $value === null ? null : trim($value);

        return $value === '' ? null : $value;
    }
}
