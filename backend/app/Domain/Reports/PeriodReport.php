<?php

namespace App\Domain\Reports;

use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Finance\Actions\ManageCategories;
use App\Domain\Finance\MonthlySummary;
use App\Domain\Habits\HabitStats;
use App\Domain\Habits\Models\Habit;
use App\Domain\Habits\Models\HabitCompletion;
use App\Domain\Habits\Models\HabitSchedule;
use App\Domain\Habits\Models\HabitSkip;
use App\Domain\Identity\Models\User;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\PhysicalCare\Models\SleepLog;
use App\Domain\PhysicalCare\Models\WaterEntry;
use App\Domain\PhysicalCare\Models\WaterGoal;
use App\Domain\Shared\Money\Currency;
use App\Domain\Shared\Time\LocalDate;

/**
 * Weekly (FR-RPT-001, US-120) and monthly (EC-19) report. Read model: computed on request from the member's own
 * records (owner scope), never stored (ERD §1.5). Rules and rounding: docs/architecture/11-notifications-and-reports.md §4.
 *
 * Descriptive only: counts, totals and averages. No scores, advice or cause claims (FR-EMO-005).
 * A section is null when its area is hidden (FR-CORE-011, US-120 AC2).
 */
final class PeriodReport
{
    public function __construct(private readonly MonthlySummary $finance) {}

    /** @return array<string, mixed> */
    public function for(User $user, Period $period): array
    {
        $visible = $user->visibleModules();
        $selfCare = in_array('self_care', $visible, true);
        $next = $period->kind === 'week' ? Period::addDays($period->from, 7) : null;
        $nextMonthFirst = Period::addDays($period->to, 1);

        return [
            'kind' => $period->kind,
            'period' => [
                'key' => $period->key,
                'from' => $period->from,
                'to' => $period->to,
                'in_progress' => $period->inProgress(),
                'previous' => $period->previousKey(),
                'next' => $nextMonthFirst <= $period->today ? ($next ?? substr($nextMonthFirst, 0, 7)) : null,
            ],
            'time_zone' => $user->time_zone,
            'week_start' => (int) $user->week_start,
            'habits' => in_array('habits', $visible, true) ? $this->habits($user, $period) : null,
            'mood' => $selfCare ? $this->mood($period) : null,
            'sleep' => $selfCare ? $this->sleep($period) : null,
            'water' => $selfCare ? $this->water($period) : null,
            'spending' => in_array('money', $visible, true) ? $this->spending($user, $period) : null,
            'journal' => in_array('journal', $visible, true) ? [
                'entries' => JournalEntry::query()->whereBetween('entry_date', [$period->from, $period->to])->count(),
            ] : null,
        ];
    }

    /**
     * Done versus expected habit days. Day-based habits: each scheduled day up to today counts once; a skipped day
     * and today (until done) are not expected. Times-per-week habits: each week that starts in the period counts its
     * target once the week is over, or earlier if already met. Archived habits count up to their archive date.
     *
     * @return array{done: int, expected: int, percent: ?int, tracked: int}
     */
    private function habits(User $user, Period $period): array
    {
        $habits = Habit::query()->get(['id', 'completion_type', 'daily_target', 'archived_at']);
        $ids = $habits->pluck('id')->all();
        $today = $period->today;
        $lookTo = min(Period::addDays($period->to, 6), $today);
        $schedules = HabitSchedule::query()->whereIn('habit_id', $ids)->orderBy('effective_from')->get()->groupBy('habit_id');
        $completions = HabitCompletion::query()->whereIn('habit_id', $ids)->whereBetween('local_date', [$period->from, $lookTo])
            ->get(['habit_id', 'local_date', 'count'])->groupBy('habit_id');
        $skips = HabitSkip::query()->whereIn('habit_id', $ids)->whereBetween('local_date', [$period->from, $lookTo])
            ->get(['habit_id', 'local_date'])->groupBy('habit_id');
        $weekStart = (int) $user->week_start;

        $done = 0;
        $expected = 0;
        $tracked = 0;
        foreach ($habits as $habit) {
            $stats = new HabitStats(
                ($schedules[$habit->id] ?? collect())->map(fn (HabitSchedule $s) => $s->toRule())->all(),
                ($completions[$habit->id] ?? collect())->mapWithKeys(fn ($c) => [$c->local_date->toDateString() => (int) $c->count])->all(),
                ($skips[$habit->id] ?? collect())->mapWithKeys(fn ($s) => [$s->local_date->toDateString() => true])->all(),
                $habit->target(),
                $today,
                $weekStart,
            );
            $archived = $habit->archived_at ? LocalDate::of($habit->archived_at, $user->time_zone) : null;
            $end = $archived ? min($period->lastCounted(), $archived) : $period->lastCounted();
            [$habitDone, $habitExpected] = [0, 0];

            for ($d = $period->from; $d <= $end; $d = Period::addDays($d, 1)) {
                $s = $stats->scheduleOn($d);
                if ($s === null || HabitStats::isWeekBased($s) || ! $stats->isScheduled($d)) {
                    continue;
                }
                if ($stats->isDone($d)) {
                    $habitDone++;
                    $habitExpected++;
                } elseif (! $stats->isSkipped($d) && $d !== $today) {
                    $habitExpected++;
                }
            }

            for ($w = Period::weekStartOf($period->from, $weekStart); $w <= $end; $w = Period::addDays($w, 7)) {
                if ($w < $period->from) {
                    continue;
                }
                $weekEnd = Period::addDays($w, 6);
                $last = min($weekEnd, $today, $archived ?? $weekEnd);
                $s = $stats->scheduleOn($last);
                if (! HabitStats::isWeekBased($s)) {
                    continue;
                }
                $days = 0;
                for ($d = $w; $d <= $last; $d = Period::addDays($d, 1)) {
                    if ($stats->scheduleOn($d) !== null && $stats->isDone($d)) {
                        $days++;
                    }
                }
                $target = (int) $s['n'];
                $finished = $weekEnd < $today && ($archived === null || $archived >= $weekEnd);
                if ($finished || $days >= $target) {
                    $habitExpected += $target;
                    $habitDone += min($days, $target);
                }
            }

            if ($habitExpected > 0) {
                $tracked++;
            }
            $done += $habitDone;
            $expected += $habitExpected;
        }

        return ['done' => $done, 'expected' => $expected, 'percent' => $expected > 0 ? intdiv($done * 100, $expected) : null, 'tracked' => $tracked];
    }

    /** @return array{checkins: int, average: ?string} average on the 1–5 scale, one decimal, half up */
    private function mood(Period $period): array
    {
        $row = MoodCheckin::query()->whereBetween('local_date', [$period->from, $period->to])
            ->selectRaw('count(*) AS n, coalesce(sum(mood), 0) AS total')->toBase()->first();
        $n = (int) $row->n;

        return ['checkins' => $n, 'average' => $n > 0 ? self::tenths((int) $row->total, $n) : null];
    }

    /** @return array{nights: int, average_minutes: ?int} nights by wake date; average rounded down to the minute */
    private function sleep(Period $period): array
    {
        $row = SleepLog::query()->whereBetween('local_date', [$period->from, $period->to])
            ->selectRaw('count(*) AS n, coalesce(sum(extract(epoch FROM wake_at - bed_at)), 0)::bigint AS seconds')->toBase()->first();
        $n = (int) $row->n;

        return ['nights' => $n, 'average_minutes' => $n > 0 ? intdiv((int) $row->seconds, $n * 60) : null];
    }

    /** @return array{goal_met_days: int, days: int} days counted up to today; each day uses the goal in effect that day */
    private function water(Period $period): array
    {
        $totals = WaterEntry::query()->whereBetween('local_date', [$period->from, $period->lastCounted()])
            ->groupBy('local_date')->selectRaw('local_date, sum(amount_ml) AS ml')->toBase()->get()
            ->mapWithKeys(fn ($r) => [substr((string) $r->local_date, 0, 10) => (int) $r->ml]);
        $goals = WaterGoal::query()->where('effective_from', '<=', $period->lastCounted())->orderBy('effective_from')
            ->get(['effective_from', 'daily_goal_ml'])
            ->map(fn ($g) => [$g->effective_from->toDateString(), (int) $g->daily_goal_ml])->all();
        $default = (int) config('lifeos.default_water_goal_ml');

        $met = 0;
        $dates = $period->countedDates();
        foreach ($dates as $d) {
            $goal = $default;
            foreach ($goals as [$from, $ml]) {
                if ($from > $d) {
                    break;
                }
                $goal = $ml;
            }
            if (($totals[$d] ?? 0) >= $goal) {
                $met++;
            }
        }

        return ['goal_met_days' => $met, 'days' => count($dates)];
    }

    /** @return array<string, mixed> */
    private function spending(User $user, Period $period): array
    {
        ManageCategories::ensureDefaults($user->id);

        return [
            'currency' => $user->currency,
            'currency_minor_unit' => Currency::exponent($user->currency),
            ...$this->finance->spending($user, $period->from, $period->to),
        ];
    }

    /** sum / n to one decimal, half up, with integers only: "3.4". */
    public static function tenths(int $sum, int $n): string
    {
        $tenths = intdiv($sum * 20 + $n, 2 * $n);

        return intdiv($tenths, 10).'.'.($tenths % 10);
    }
}
