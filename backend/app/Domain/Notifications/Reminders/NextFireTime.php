<?php

namespace App\Domain\Notifications\Reminders;

use Carbon\CarbonImmutable;
use DateTimeZone;
use LogicException;

/**
 * The one place reminder times meet the tz database (ADR-0009, EC-02).
 * - A local time that a daylight-saving jump skips fires at the first valid minute after the jump.
 * - A local time that occurs twice when clocks go back fires once, at its first occurrence.
 */
final class NextFireTime
{
    /** First occurrence strictly after $after, as UTC. $weekdays is the ISO bitmask (Mon = 1 … Sun = 64). */
    public static function after(string $localTime, int $weekdays, string $timeZone, CarbonImmutable $after): CarbonImmutable
    {
        if ($weekdays < 1 || $weekdays > 127) {
            throw new LogicException('Weekday mask must be 1..127.');
        }
        $zone = new DateTimeZone($timeZone);
        $hhmm = substr($localTime, 0, 5);
        $startDate = $after->setTimezone($zone)->toDateString();

        for ($i = 0; $i <= 8; $i++) {
            $date = CarbonImmutable::createFromFormat('!Y-m-d', $startDate, $zone)->addDays($i)->toDateString();
            $iso = (int) CarbonImmutable::createFromFormat('!Y-m-d', $date, 'UTC')->format('N');
            if (($weekdays & (1 << ($iso - 1))) === 0) {
                continue;
            }
            $candidate = self::wallTime($date, $hhmm, $zone);
            if ($candidate->greaterThan($after)) {
                return $candidate->utc();
            }
        }

        throw new LogicException('No reminder occurrence within 8 days.');
    }

    /** The instant a member's clock shows $hhmm on $date, with the DST rules above. */
    /**
     * One-time rule (ADR-0018): the instant of `$localTime` on `$date` in the zone, or null when that is not after `$after`.
     * DST gaps and repeats follow wallTime(), like repeating rules (EC-02).
     */
    public static function once(string $localTime, string $date, string $timeZone, CarbonImmutable $after): ?CarbonImmutable
    {
        $at = self::wallTime($date, substr($localTime, 0, 5), new DateTimeZone($timeZone))->utc();

        return $at->greaterThan($after) ? $at : null;
    }

    public static function wallTime(string $date, string $hhmm, DateTimeZone $zone): CarbonImmutable
    {
        [$h, $m] = array_map('intval', explode(':', $hhmm));
        [$y, $mo, $d] = array_map('intval', explode('-', $date));
        $c = CarbonImmutable::create($y, $mo, $d, $h, $m, 0, $zone);

        if ($c->format('Y-m-d H:i') === "{$date} {$hhmm}") {
            $hourEarlier = CarbonImmutable::createFromTimestamp($c->getTimestamp() - 3600, $zone);

            return $hourEarlier->format('Y-m-d H:i') === "{$date} {$hhmm}" ? $hourEarlier : $c;
        }

        // Skipped by a forward jump: fire when the jump happens (first valid minute after it).
        $dayStart = CarbonImmutable::create($y, $mo, $d, 0, 0, 0, $zone)->getTimestamp();
        foreach (array_slice($zone->getTransitions($dayStart, $dayStart + 2 * 86400), 1) as $t) {
            $at = CarbonImmutable::createFromTimestamp($t['ts'], $zone);
            if ($at->toDateString() === $date && $at->format('H:i') > $hhmm) {
                return $at;
            }
        }

        return $c;
    }
}
