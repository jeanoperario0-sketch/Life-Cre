<?php

namespace App\Domain\Habits;

use Carbon\CarbonImmutable;

/**
 * Pure streak, rate and day-status computation for one habit (docs/architecture/08-planning-rules.md §1).
 * Nothing here touches the database, so every rule is unit-tested directly.
 */
final class HabitStats
{
    /** @var list<array{from: string, type: string, mask: ?int, n: ?int}> ascending by `from` */
    private array $schedules;

    /**
     * @param  list<array{from: string, type: string, mask: ?int, n: ?int}>  $schedules
     * @param  array<string, int>  $counts  local date => count
     * @param  array<string, true>  $skips  local date => true
     */
    public function __construct(
        array $schedules,
        private readonly array $counts,
        private readonly array $skips,
        private readonly int $target,
        private readonly string $today,
        private readonly int $weekStart,
    ) {
        usort($schedules, fn ($a, $b) => strcmp($a['from'], $b['from']));
        $this->schedules = $schedules;
    }

    public function start(): ?string
    {
        return $this->schedules[0]['from'] ?? null;
    }

    /** @return array{from: string, type: string, mask: ?int, n: ?int}|null */
    public function scheduleOn(string $date): ?array
    {
        $found = null;
        foreach ($this->schedules as $s) {
            if ($s['from'] > $date) {
                break;
            }
            $found = $s;
        }

        return $found;
    }

    public static function isWeekBased(?array $schedule): bool
    {
        return $schedule !== null && $schedule['type'] === 'times_per_week';
    }

    public function isScheduled(string $date): bool
    {
        $s = $this->scheduleOn($date);

        return match ($s['type'] ?? null) {
            null => false,
            'daily', 'times_per_week' => true,
            'weekdays' => ($s['mask'] & (1 << (self::isoDay($date) - 1))) !== 0,
        };
    }

    public function isDone(string $date): bool
    {
        return ($this->counts[$date] ?? 0) >= $this->target;
    }

    /** Logged count on a date (0 when nothing was logged). */
    public function countOn(string $date): int
    {
        return (int) ($this->counts[$date] ?? 0);
    }

    public function isSkipped(string $date): bool
    {
        return isset($this->skips[$date]);
    }

    /** not_tracked | unscheduled | done | partial | skipped | pending | missed | open (week-based, past, not done) */
    public function status(string $date): string
    {
        $s = $this->scheduleOn($date);
        if ($s === null || $date > $this->today) {
            return 'not_tracked';
        }
        if ($this->isDone($date)) {
            return $this->isScheduled($date) ? 'done' : 'unscheduled';
        }
        if (isset($this->skips[$date])) {
            return 'skipped';
        }
        if (! $this->isScheduled($date)) {
            return 'unscheduled';
        }
        if (($this->counts[$date] ?? 0) > 0) {
            return $date === $this->today ? 'partial' : (self::isWeekBased($s) ? 'open' : 'missed');
        }
        if ($date === $this->today) {
            return 'pending';
        }

        return self::isWeekBased($s) ? 'open' : 'missed';
    }

    /** @return array{unit: string, current: int, longest: int} */
    public function streaks(): array
    {
        $current = $this->scheduleOn($this->today);
        if ($current === null) {
            return ['unit' => 'days', 'current' => 0, 'longest' => 0];
        }

        return self::isWeekBased($current)
            ? ['unit' => 'weeks', 'current' => $this->currentWeekStreak(), 'longest' => $this->longestWeekStreak()]
            : ['unit' => 'days', 'current' => $this->currentDayStreak(), 'longest' => $this->longestDayStreak()];
    }

    /** Whole percentage for the last $days local dates, or null when nothing was expected. */
    public function rate(int $days): ?int
    {
        $start = $this->start();
        if ($start === null) {
            return null;
        }
        $expected = 0.0;
        $done = 0;
        for ($i = $days - 1; $i >= 0; $i--) {
            $d = self::addDays($this->today, -$i);
            if ($d < $start) {
                continue;
            }
            $s = $this->scheduleOn($d);
            $isDone = $this->isDone($d);
            if ($d === $this->today && ! $isDone) {
                continue;
            }
            if (self::isWeekBased($s)) {
                $expected += $s['n'] / 7;
                $done += $isDone ? 1 : 0;

                continue;
            }
            if (! $this->isScheduled($d) || (isset($this->skips[$d]) && ! $isDone)) {
                continue;
            }
            $expected += 1;
            $done += $isDone ? 1 : 0;
        }

        return $expected > 0 ? (int) min(100, round($done / $expected * 100)) : null;
    }

    /** Done days and target for the week containing $date (week-based habits). @return array{done: int, target: int} */
    public function week(string $date): array
    {
        $from = $this->weekStartOf($date);
        $done = 0;
        for ($i = 0; $i < 7; $i++) {
            $d = self::addDays($from, $i);
            if ($d <= $this->today && $this->scheduleOn($d) !== null && $this->isDone($d)) {
                $done++;
            }
        }
        $s = $this->scheduleOn(min($this->today, self::addDays($from, 6))) ?? $this->scheduleOn($date);

        return ['done' => $done, 'target' => (int) ($s['n'] ?? 0)];
    }

    private function currentDayStreak(): int
    {
        $streak = $this->isDone($this->today) && $this->isScheduled($this->today) ? 1 : 0;
        $start = $this->start();
        for ($d = self::addDays($this->today, -1); $d >= $start; $d = self::addDays($d, -1)) {
            if (self::isWeekBased($this->scheduleOn($d))) {
                break;
            }
            $status = $this->status($d);
            if ($status === 'done') {
                $streak++;
            } elseif ($status === 'missed') {
                break;
            }
        }

        return $streak;
    }

    private function longestDayStreak(): int
    {
        $best = 0;
        $run = 0;
        for ($d = $this->start(); $d <= $this->today; $d = self::addDays($d, 1)) {
            if (self::isWeekBased($this->scheduleOn($d))) {
                $run = 0;

                continue;
            }
            $status = $this->status($d);
            if ($status === 'done') {
                $best = max($best, ++$run);
            } elseif ($status === 'missed') {
                $run = 0;
            }
        }

        return $best;
    }

    private function weekMet(string $weekFrom): ?bool
    {
        $end = min($this->today, self::addDays($weekFrom, 6));
        $s = $this->scheduleOn($end);
        if (! self::isWeekBased($s)) {
            return null; // different kind: ends the walk
        }

        return $this->week($weekFrom)['done'] >= $s['n'];
    }

    private function currentWeekStreak(): int
    {
        $week = $this->weekStartOf($this->today);
        $streak = $this->weekMet($week) ? 1 : 0;
        $start = $this->start();
        for ($w = self::addDays($week, -7); self::addDays($w, 6) >= $start; $w = self::addDays($w, -7)) {
            if ($this->weekMet($w) !== true) {
                break;
            }
            $streak++;
        }

        return $streak;
    }

    private function longestWeekStreak(): int
    {
        $best = 0;
        $run = 0;
        $current = $this->weekStartOf($this->today);
        for ($w = $this->weekStartOf($this->start()); $w <= $current; $w = self::addDays($w, 7)) {
            $met = $this->weekMet($w);
            if ($met === true) {
                $best = max($best, ++$run);
            } elseif ($w !== $current) {
                $run = 0;
            }
        }

        return $best;
    }

    public function weekStartOf(string $date): string
    {
        return self::addDays($date, -((self::isoDay($date) - $this->weekStart + 7) % 7));
    }

    public static function isoDay(string $date): int
    {
        return (int) CarbonImmutable::createFromFormat('!Y-m-d', $date, 'UTC')->format('N');
    }

    public static function addDays(string $date, int $days): string
    {
        return CarbonImmutable::createFromFormat('!Y-m-d', $date, 'UTC')->addDays($days)->toDateString();
    }
}
