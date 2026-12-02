<?php

namespace App\Domain\Planner;

use App\Domain\Notifications\Reminders\NextFireTime;
use Carbon\CarbonImmutable;
use DateTimeZone;

/**
 * Expands one event into occurrences (FR-PLAN-004; rules in 08-planning-rules §5). Pure: no database.
 *
 * - The occurrence date is the event's local start date in its own zone; repeats step from the first one
 *   (daily +n days, weekly +7n, monthly +n months with the day clamped to the month's end, as for tasks).
 * - Timed repeats keep the local wall time in the event's zone (EC-02) and the original length in minutes.
 *   A start inside a spring-forward gap moves to the jump; in a repeated hour the first one is used.
 * - Exceptions replace or cancel the occurrence on their date.
 */
final class EventOccurrences
{
    private const MAX = 400;

    /**
     * @param  array{id: string, title: string, is_all_day: bool, starts_at: ?CarbonImmutable, ends_at: ?CarbonImmutable, start_date: ?string, end_date: ?string, time_zone: string, recurrence: string, recurrence_until: ?string}  $event
     * @param  array<string, array{is_cancelled: bool, title: ?string, starts_at: ?CarbonImmutable, ends_at: ?CarbonImmutable}>  $exceptions  by occurrence date
     * @return list<array<string, mixed>>
     */
    public static function between(array $event, array $exceptions, string $from, string $to, string $viewZone): array
    {
        $zone = new DateTimeZone($event['time_zone']);
        $firstDate = $event['is_all_day'] ? $event['start_date'] : $event['starts_at']->setTimezone($zone)->toDateString();
        $spanDays = $event['is_all_day'] ? self::days($event['start_date'], $event['end_date']) : 0;
        $wall = $event['is_all_day'] ? null : $event['starts_at']->setTimezone($zone)->format('H:i');
        $minutes = $event['is_all_day'] ? 0 : (int) $event['starts_at']->diffInMinutes($event['ends_at']);
        // Timed occurrences can show on the next local day in a zone ahead of the event's zone: look one day wider.
        $scanFrom = self::add($from, -($spanDays + 2));
        $scanTo = self::add($to, 2);

        $out = [];
        $n = self::firstIndex($event['recurrence'], $firstDate, $scanFrom);
        for ($i = 0; $i < self::MAX; $i++, $n++) {
            $date = self::nth($event['recurrence'], $firstDate, $n);
            if ($date === null || $date > $scanTo || ($event['recurrence_until'] !== null && $date > $event['recurrence_until'])) {
                break;
            }
            $exception = $exceptions[$date] ?? null;
            if ($exception !== null && $exception['is_cancelled']) {
                continue;
            }
            if ($event['is_all_day']) {
                $occ = ['start_date' => $date, 'end_date' => self::add($date, $spanDays), 'starts_at' => null, 'ends_at' => null];
                $first = $occ['start_date'];
                $last = $occ['end_date'];
            } else {
                $start = NextFireTime::wallTime($date, $wall, $zone)->utc();
                $end = $start->addMinutes($minutes);
                if ($exception !== null && $exception['starts_at'] !== null) {
                    $start = $exception['starts_at']->utc();
                    $end = $exception['ends_at']->utc();
                }
                $occ = ['start_date' => null, 'end_date' => null, 'starts_at' => $start, 'ends_at' => $end];
                $first = $start->setTimezone($viewZone)->toDateString();
                $last = $end->subSecond()->setTimezone($viewZone)->toDateString();
            }
            if ($last < $from || $first > $to) {
                continue;
            }
            $out[] = [
                'event_id' => $event['id'],
                'occurrence_date' => $date,
                'title' => $exception['title'] ?? $event['title'],
                'is_all_day' => $event['is_all_day'],
                'start_date' => $occ['start_date'],
                'end_date' => $occ['end_date'],
                'starts_at' => $occ['starts_at']?->toIso8601ZuluString(),
                'ends_at' => $occ['ends_at']?->toIso8601ZuluString(),
                'recurrence' => $event['recurrence'],
                'is_changed' => $exception !== null,
            ];
            if ($event['recurrence'] === 'none') {
                break;
            }
        }

        return $out;
    }

    /** Local start date of the n-th occurrence (0 = first), or null when a one-off has no more. */
    public static function nth(string $recurrence, string $first, int $n): ?string
    {
        $d = CarbonImmutable::createFromFormat('!Y-m-d', $first, 'UTC');

        return match ($recurrence) {
            'none' => $n === 0 ? $first : null,
            'daily' => $d->addDays($n)->toDateString(),
            'weekly' => $d->addWeeks($n)->toDateString(),
            'monthly' => $d->addMonthsNoOverflow($n)->toDateString(),
        };
    }

    /** Whether $date is an occurrence date of the series (ignores exceptions and the end date). */
    public static function isOccurrence(string $recurrence, string $first, string $date): bool
    {
        if ($date < $first) {
            return false;
        }
        // firstIndex() may start a step early (monthly); walk forward to the first date on or after $date.
        for ($n = self::firstIndex($recurrence, $first, $date); ($d = self::nth($recurrence, $first, $n)) !== null && $d < $date; $n++);

        return $d === $date;
    }

    private static function firstIndex(string $recurrence, string $first, string $from): int
    {
        if ($from <= $first) {
            return 0;
        }
        $a = CarbonImmutable::createFromFormat('!Y-m-d', $first, 'UTC');
        $b = CarbonImmutable::createFromFormat('!Y-m-d', $from, 'UTC');

        return match ($recurrence) {
            'none' => 0,
            'daily' => (int) $a->diffInDays($b),
            'weekly' => intdiv((int) $a->diffInDays($b) + 6, 7),
            'monthly' => max(0, (int) floor($a->diffInMonths($b)) - 1),
        };
    }

    private static function days(string $a, string $b): int
    {
        return (int) CarbonImmutable::createFromFormat('!Y-m-d', $a, 'UTC')->diffInDays(CarbonImmutable::createFromFormat('!Y-m-d', $b, 'UTC'));
    }

    private static function add(string $date, int $days): string
    {
        return CarbonImmutable::createFromFormat('!Y-m-d', $date, 'UTC')->addDays($days)->toDateString();
    }
}
