<?php

namespace App\Domain\Notifications\Reminders;

use Carbon\CarbonImmutable;
use DateTimeZone;

/** FR-NOT-003/007: a reminder due inside quiet hours is held until they end. Windows may cross midnight. */
final class QuietHours
{
    /** When quiet hours end, if $now falls inside them; null otherwise. Times are 'HH:MM[:SS]' in $timeZone. */
    public static function deferUntil(?string $start, ?string $end, string $timeZone, CarbonImmutable $now): ?CarbonImmutable
    {
        if ($start === null || $end === null) {
            return null;
        }
        $zone = new DateTimeZone($timeZone);
        $local = $now->setTimezone($zone);
        $t = $local->format('H:i');
        $s = substr($start, 0, 5);
        $e = substr($end, 0, 5);
        $today = $local->toDateString();

        if ($s < $e) {
            $inside = $t >= $s && $t < $e;
            $endDate = $today;
        } else {
            $inside = $t >= $s || $t < $e;
            $endDate = $t < $e ? $today : CarbonImmutable::createFromFormat('!Y-m-d', $today, $zone)->addDay()->toDateString();
        }

        return $inside ? NextFireTime::wallTime($endDate, $e, $zone)->utc() : null;
    }
}
