<?php

namespace App\Domain\Shared\Time;

use App\Domain\Shared\Errors\ApiException;
use Carbon\CarbonImmutable;

/**
 * Member calendar dates (ADR-0006).
 * - Stored as `local_date`, captured at action time in the member's time zone.
 * - Client-sent dates are accepted from today − backfill window (P-07) up to today + 1
 *   (±1 day tolerance at midnight, EC-03). Older → `outside_backfill_window`; later → `future_date`.
 */
final class LocalDate
{
    public static function today(string $timeZone, ?CarbonImmutable $now = null): string
    {
        return ($now ?? CarbonImmutable::now())->setTimezone($timeZone)->toDateString();
    }

    public static function of(CarbonImmutable $instant, string $timeZone): string
    {
        return $instant->setTimezone($timeZone)->toDateString();
    }

    /** Validates a member-supplied date for a log entry; null means today. */
    public static function forLog(?string $localDate, string $timeZone, string $field = 'local_date'): string
    {
        $today = CarbonImmutable::now($timeZone)->startOfDay();
        if ($localDate === null) {
            return $today->toDateString();
        }
        $date = CarbonImmutable::createFromFormat('!Y-m-d', $localDate, $timeZone);
        $window = (int) config('lifeos.backfill_days');

        if ($date->lessThan($today->subDays($window))) {
            throw ApiException::field(
                'outside_backfill_window',
                $field,
                "You can add entries for the last {$window} days only.",
            );
        }
        if ($date->greaterThan($today->addDay())) {
            throw ApiException::field('future_date', $field, "You can't log a future date.");
        }

        return $date->toDateString();
    }
}
