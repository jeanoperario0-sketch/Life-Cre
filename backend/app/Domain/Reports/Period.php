<?php

namespace App\Domain\Reports;

use App\Domain\Identity\Models\User;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Money\Month;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;

/**
 * A report period: one week aligned to the member's first day of week (FR-RPT-001) or one calendar month
 * (EC-19). Both are closed ranges of local dates, so no time-zone arithmetic happens after "today" is known.
 */
final class Period
{
    private function __construct(
        public readonly string $kind,
        public readonly string $key,
        public readonly string $from,
        public readonly string $to,
        public readonly string $today,
    ) {}

    public static function week(User $user, ?string $start): self
    {
        $today = LocalDate::today($user->time_zone);
        $weekStart = (int) $user->week_start;
        $current = self::weekStartOf($today, $weekStart);
        if ($start === null) {
            $start = $current;
        }
        $date = preg_match('/^\d{4}-\d{2}-\d{2}$/', $start) === 1 ? CarbonImmutable::createFromFormat('!Y-m-d', $start, 'UTC') : false;
        if ($date === false || $date->toDateString() !== $start) {
            throw ApiException::field('validation_failed', 'week', 'Choose the first day of a week, like '.$current.'.');
        }
        if (self::weekStartOf($start, $weekStart) !== $start) {
            $day = CarbonImmutable::createFromFormat('!Y-m-d', $current, 'UTC')->format('l');
            throw ApiException::field('not_week_start', 'week', "Your weeks start on {$day}. Choose a {$day}, like ".self::weekStartOf($start, $weekStart).'.');
        }
        if ($start > $today) {
            throw ApiException::field('future_period', 'week', "This week hasn't started yet.");
        }

        return new self('week', $start, $start, self::addDays($start, 6), $today);
    }

    public static function month(User $user, ?string $key): self
    {
        $today = LocalDate::today($user->time_zone);
        $month = Month::of($key ?? substr($today, 0, 7));
        if ($month->first > $today) {
            throw ApiException::field('future_period', 'month', "This month hasn't started yet.");
        }

        return new self('month', $month->key, $month->first, $month->last, $today);
    }

    /** True while the period still contains today: figures can still change. */
    public function inProgress(): bool
    {
        return $this->to >= $this->today;
    }

    /** Last local date with final or partial data: the period end, or today if earlier. */
    public function lastCounted(): string
    {
        return min($this->to, $this->today);
    }

    /** @return list<string> every local date from `from` to lastCounted() */
    public function countedDates(): array
    {
        $dates = [];
        for ($d = $this->from; $d <= $this->lastCounted(); $d = self::addDays($d, 1)) {
            $dates[] = $d;
        }

        return $dates;
    }

    public function previousKey(): string
    {
        return $this->kind === 'week'
            ? self::addDays($this->from, -7)
            : CarbonImmutable::createFromFormat('!Y-m-d', $this->from, 'UTC')->subMonth()->format('Y-m');
    }

    public static function weekStartOf(string $date, int $weekStart): string
    {
        $iso = (int) CarbonImmutable::createFromFormat('!Y-m-d', $date, 'UTC')->format('N');

        return self::addDays($date, -(($iso - $weekStart + 7) % 7));
    }

    public static function addDays(string $date, int $days): string
    {
        return CarbonImmutable::createFromFormat('!Y-m-d', $date, 'UTC')->addDays($days)->toDateString();
    }
}
