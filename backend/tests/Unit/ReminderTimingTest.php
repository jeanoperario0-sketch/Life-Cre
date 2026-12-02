<?php

use App\Domain\Notifications\Reminders\NextFireTime;
use App\Domain\Notifications\Reminders\QuietHours;
use Carbon\CarbonImmutable;

/** ADR-0009 timing, EC-02 (DST) and FR-NOT-007 (quiet hours). */
const EVERY_DAY = 127; // all seven ISO weekday bits

function nextFire(string $time, int $mask, string $tz, string $after): string
{
    return NextFireTime::after($time, $mask, $tz, CarbonImmutable::parse($after))->toIso8601ZuluString();
}

it('fires at the member local time on the next matching day', function () {
    expect(nextFire('21:00', EVERY_DAY, 'Asia/Manila', '2026-12-01T12:59:00Z'))->toBe('2026-12-01T13:00:00Z')
        ->and(nextFire('21:00', EVERY_DAY, 'Asia/Manila', '2026-12-01T13:00:00Z'))->toBe('2026-12-02T13:00:00Z')
        // 2026-12-01 is a Tuesday; Mondays only (bit 1) means next Monday 7 Dec.
        ->and(nextFire('07:30', 1, 'Asia/Manila', '2026-12-01T00:00:00Z'))->toBe('2026-12-06T23:30:00Z');
});

it('keeps 21:00 local on both sides of a daylight-saving change (EC-02)', function () {
    expect(nextFire('21:00', EVERY_DAY, 'America/New_York', '2026-03-07T12:00:00Z'))->toBe('2026-03-08T02:00:00Z') // EST
        ->and(nextFire('21:00', EVERY_DAY, 'America/New_York', '2026-03-08T12:00:00Z'))->toBe('2026-03-09T01:00:00Z') // EDT
        ->and(nextFire('21:00', EVERY_DAY, 'Europe/London', '2026-10-25T12:00:00Z'))->toBe('2026-10-25T21:00:00Z'); // GMT after fall-back
});

it('fires a skipped local time at the first valid minute after the jump (EC-02)', function () {
    // 2026-03-08 02:00 EST jumps to 03:00 EDT (07:00Z); 02:30 does not exist.
    expect(nextFire('02:30', EVERY_DAY, 'America/New_York', '2026-03-08T05:00:00Z'))->toBe('2026-03-08T07:00:00Z');
});

it('fires a repeated local time once, at its first occurrence (EC-02)', function () {
    // 2026-11-01 01:30 happens at 05:30Z (EDT) and again at 06:30Z (EST).
    $first = nextFire('01:30', EVERY_DAY, 'America/New_York', '2026-11-01T04:00:00Z');
    expect($first)->toBe('2026-11-01T05:30:00Z')
        ->and(nextFire('01:30', EVERY_DAY, 'America/New_York', $first))->toBe('2026-11-02T06:30:00Z');
});

it('holds reminders inside quiet hours, including windows that cross midnight', function () {
    $at = fn (string $utc) => QuietHours::deferUntil('22:00:00', '07:00:00', 'Asia/Manila', CarbonImmutable::parse($utc))?->toIso8601ZuluString();
    expect($at('2026-12-01T13:59:00Z'))->toBeNull()                       // 21:59
        ->and($at('2026-12-01T14:00:00Z'))->toBe('2026-12-01T23:00:00Z') // 22:00 → 07:00 next day
        ->and($at('2026-12-01T20:00:00Z'))->toBe('2026-12-01T23:00:00Z') // 04:00 → 07:00 same day
        ->and($at('2026-12-01T23:00:00Z'))->toBeNull()                    // 07:00, window over
        ->and(QuietHours::deferUntil('13:00', '15:00', 'UTC', CarbonImmutable::parse('2026-12-01T14:00:00Z'))?->toIso8601ZuluString())->toBe('2026-12-01T15:00:00Z')
        ->and(QuietHours::deferUntil(null, null, 'UTC', CarbonImmutable::now()))->toBeNull();
});
