<?php

use App\Domain\Habits\HabitStats;

/** docs/architecture/08-planning-rules.md §1, US-053. 2026-12-02 is a Wednesday. */
function stats(array $schedules, array $doneDates = [], array $skips = [], int $target = 1, string $today = '2026-12-02', int $weekStart = 1, array $counts = []): HabitStats
{
    $c = $counts;
    foreach ($doneDates as $d) {
        $c[$d] = $target;
    }

    return new HabitStats($schedules, $c, array_fill_keys($skips, true), $target, $today, $weekStart);
}

function daily(string $from): array
{
    return ['from' => $from, 'type' => 'daily', 'mask' => null, 'n' => null];
}

function onDays(string $from, array $iso): array
{
    return ['from' => $from, 'type' => 'weekdays', 'mask' => array_reduce($iso, fn ($m, $d) => $m | (1 << ($d - 1)), 0), 'n' => null];
}

function perWeek(string $from, int $n): array
{
    return ['from' => $from, 'type' => 'times_per_week', 'mask' => null, 'n' => $n];
}

it('counts a Mon/Wed/Fri streak over unscheduled days (US-053 AC1)', function () {
    // Last four scheduled days before today: Mon 30 Nov, Fri 27, Wed 25, Mon 23. Today (Wed 2 Dec) pending.
    $s = stats([onDays('2026-11-01', [1, 3, 5])], ['2026-11-23', '2026-11-25', '2026-11-27', '2026-11-30']);
    expect($s->streaks())->toBe(['unit' => 'days', 'current' => 4, 'longest' => 4])
        ->and($s->status('2026-12-01'))->toBe('unscheduled')
        ->and($s->status('2026-12-02'))->toBe('pending');
});

it('does not break today until the local day ends (US-053 AC2)', function () {
    $s = stats([daily('2026-11-25')], ['2026-11-29', '2026-11-30', '2026-12-01']);
    expect($s->streaks()['current'])->toBe(3);
    $done = stats([daily('2026-11-25')], ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
    expect($done->streaks()['current'])->toBe(4);
});

it('stops a streak at a missed day and keeps the longest run', function () {
    $s = stats([daily('2026-11-20')], ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-25', '2026-12-01']);
    expect($s->streaks())->toBe(['unit' => 'days', 'current' => 1, 'longest' => 4])
        ->and($s->status('2026-11-24'))->toBe('missed');
});

it('treats a skipped day as neutral for streaks and rates (ADR-0018)', function () {
    $s = stats([daily('2026-11-26')], ['2026-11-26', '2026-11-27', '2026-11-29', '2026-11-30', '2026-12-01'], ['2026-11-28']);
    expect($s->streaks()['current'])->toBe(5)
        ->and($s->status('2026-11-28'))->toBe('skipped')
        ->and($s->rate(7))->toBe(100); // 26 Nov – 1 Dec: 5 done of 5 expected (skip and pending today excluded)
});

it('computes 30-day rate 70 % for 21 of 30 scheduled days (US-053 AC3)', function () {
    $dates = [];
    for ($i = 1; $i <= 21; $i++) {
        $dates[] = HabitStats::addDays('2026-12-02', -$i);
    }
    // Window: 3 Nov – 2 Dec. Today pending (excluded) → 29 days expected… so start the habit on 2 Nov and complete today.
    $s = stats([daily('2026-10-01')], [...$dates, '2026-12-02']);
    expect($s->rate(30))->toBe(73); // 22 of 30
    $s = stats([daily('2026-10-01')], array_slice($dates, 0, 21), today: '2026-12-02');
    expect($s->rate(30))->toBe(72); // 21 of 29 (today pending is not counted against)
    $exact = stats([daily('2026-10-01')], [...array_slice($dates, 0, 20), '2026-12-02']);
    expect($exact->rate(30))->toBe(70); // 21 of 30
});

it('counts week-based streaks in met weeks and ignores an unmet current week (US-053 AC4)', function () {
    // Weeks start Monday. Weeks of 16, 23 Nov met (3 each); current week (30 Nov–6 Dec) has 1 so far.
    $done = ['2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23', '2026-11-24', '2026-11-26', '2026-12-01'];
    $s = stats([perWeek('2026-11-16', 3)], $done);
    expect($s->streaks())->toBe(['unit' => 'weeks', 'current' => 2, 'longest' => 2])
        ->and($s->week('2026-12-02'))->toBe(['done' => 1, 'target' => 3])
        ->and($s->status('2026-11-30'))->toBe('open');
    // Sunday week start moves the boundary: 22–28 Nov holds 23, 24, 26 → met; 29 Nov–5 Dec holds 1 Dec.
    expect(stats([perWeek('2026-11-15', 3)], $done, weekStart: 7)->week('2026-12-02'))->toBe(['done' => 1, 'target' => 3]);
});

it('applies schedule changes from their date forward only (FR-HAB-004, US-054)', function () {
    // Daily until 30 Nov, weekdays (Mon–Fri) from 1 Dec. Sat 28 / Sun 29 Nov stay scheduled under the old rule.
    $schedules = [daily('2026-11-23'), onDays('2026-12-01', [1, 2, 3, 4, 5])];
    $s = stats($schedules, ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-30', '2026-12-01']);
    expect($s->status('2026-11-28'))->toBe('missed')
        ->and($s->isScheduled('2026-12-05'))->toBeFalse()
        ->and($s->streaks()['current'])->toBe(2); // Mon 30 Nov + Tue 1 Dec; missed Sun 29 (old daily rule) stops it
});

it('treats count habits below target as partial today and missed later', function () {
    $s = stats([daily('2026-11-30')], [], target: 8, counts: ['2026-12-01' => 3, '2026-12-02' => 5]);
    expect($s->status('2026-12-02'))->toBe('partial')
        ->and($s->status('2026-12-01'))->toBe('missed')
        ->and($s->streaks()['current'])->toBe(0);
});

it('does not track days before the habit started', function () {
    $s = stats([daily('2026-12-01')], ['2026-12-01']);
    expect($s->status('2026-11-30'))->toBe('not_tracked')
        ->and($s->rate(30))->toBe(100)
        ->and(stats([daily('2026-12-02')])->rate(7))->toBeNull();
});
