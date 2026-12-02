<?php

use App\Domain\Planner\EventOccurrences;
use Carbon\CarbonImmutable;

/** FR-PLAN-004, EC-02, 08-planning-rules §5. */
function sampleEvent(array $o = []): array
{
    return [
        'id' => 'e1', 'title' => 'Yoga', 'is_all_day' => false,
        'starts_at' => CarbonImmutable::parse('2027-03-01T14:00:00Z'), 'ends_at' => CarbonImmutable::parse('2027-03-01T15:00:00Z'),
        'start_date' => null, 'end_date' => null, 'time_zone' => 'America/New_York', 'recurrence' => 'weekly', 'recurrence_until' => null, ...$o,
    ];
}

it('keeps a weekly 09:00 event at 09:00 local across the spring DST change', function () {
    $occ = EventOccurrences::between(sampleEvent(), [], '2027-03-01', '2027-03-21', 'America/New_York');
    expect(collect($occ)->pluck('starts_at')->all())->toBe(['2027-03-01T14:00:00Z', '2027-03-08T14:00:00Z', '2027-03-15T13:00:00Z'])
        ->and(collect($occ)->pluck('ends_at')->last())->toBe('2027-03-15T14:00:00Z');
});

it('applies exceptions: one occurrence changed, one cancelled (US-073 AC1)', function () {
    $exceptions = [
        '2027-03-08' => ['is_cancelled' => true, 'title' => null, 'starts_at' => null, 'ends_at' => null],
        '2027-03-15' => ['is_cancelled' => false, 'title' => 'Yoga (studio B)', 'starts_at' => CarbonImmutable::parse('2027-03-15T22:00:00Z'), 'ends_at' => CarbonImmutable::parse('2027-03-15T23:00:00Z')],
    ];
    $occ = EventOccurrences::between(sampleEvent(), $exceptions, '2027-03-01', '2027-03-28', 'America/New_York');
    expect(collect($occ)->map(fn ($o) => [$o['occurrence_date'], $o['title'], $o['is_changed']])->all())->toBe([
        ['2027-03-01', 'Yoga', false],
        ['2027-03-15', 'Yoga (studio B)', true],
        ['2027-03-22', 'Yoga', false],
    ]);
});

it('stops at the end date and starts mid-series for a later range', function () {
    $occ = EventOccurrences::between(sampleEvent(['recurrence_until' => '2027-04-05']), [], '2027-03-20', '2027-05-01', 'America/New_York');
    expect(collect($occ)->pluck('occurrence_date')->all())->toBe(['2027-03-22', '2027-03-29', '2027-04-05']);
});

it('clamps a monthly event on the 31st without drifting', function () {
    $e = sampleEvent(['starts_at' => CarbonImmutable::parse('2027-01-31T14:00:00Z'), 'ends_at' => CarbonImmutable::parse('2027-01-31T15:00:00Z'), 'recurrence' => 'monthly']);
    $occ = EventOccurrences::between($e, [], '2027-01-01', '2027-04-30', 'America/New_York');
    expect(collect($occ)->pluck('occurrence_date')->all())->toBe(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
});

it('shows a multi-day all-day event on every day it covers, and a one-off once', function () {
    $e = sampleEvent(['is_all_day' => true, 'starts_at' => null, 'ends_at' => null, 'start_date' => '2026-12-24', 'end_date' => '2026-12-26', 'recurrence' => 'none']);
    expect(EventOccurrences::between($e, [], '2026-12-26', '2026-12-31', 'UTC'))->toHaveCount(1)
        ->and(EventOccurrences::between($e, [], '2026-12-27', '2026-12-31', 'UTC'))->toBe([]);
});

it('places a timed occurrence on the viewer local date', function () {
    // 20:00 in New York is 01:00 next day in UTC.
    $e = sampleEvent(['starts_at' => CarbonImmutable::parse('2026-12-02T01:00:00Z'), 'ends_at' => CarbonImmutable::parse('2026-12-02T02:00:00Z'), 'recurrence' => 'none']);
    expect(EventOccurrences::between($e, [], '2026-12-02', '2026-12-02', 'UTC'))->toHaveCount(1)
        ->and(EventOccurrences::between($e, [], '2026-12-02', '2026-12-02', 'America/New_York'))->toBe([])
        ->and(EventOccurrences::between($e, [], '2026-12-01', '2026-12-01', 'America/New_York')[0]['occurrence_date'])->toBe('2026-12-01');
});

it('recognises occurrence dates', function () {
    expect(EventOccurrences::isOccurrence('weekly', '2027-03-01', '2027-03-15'))->toBeTrue()
        ->and(EventOccurrences::isOccurrence('weekly', '2027-03-01', '2027-03-16'))->toBeFalse()
        ->and(EventOccurrences::isOccurrence('monthly', '2027-01-31', '2027-02-28'))->toBeTrue()
        ->and(EventOccurrences::isOccurrence('none', '2027-01-31', '2027-01-31'))->toBeTrue();
});
