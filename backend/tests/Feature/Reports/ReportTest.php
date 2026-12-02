<?php

use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Habits\Models\HabitCompletion;
use App\Domain\Habits\Models\HabitSkip;
use App\Domain\Identity\Models\User;
use App\Domain\PhysicalCare\Models\SleepLog;
use App\Domain\PhysicalCare\Models\WaterEntry;
use App\Domain\PhysicalCare\Models\WaterGoal;
use App\Domain\Reports\PeriodReport;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Phase 11 — weekly (FR-RPT-001, US-120) and monthly (EC-19) reports: accuracy, boundaries, privacy. */
afterEach(fn () => CarbonImmutable::setTestNow());

/** Saves a row owned by $user, bypassing the API backfill window so past weeks can be seeded. */
function ownRow(User $user, string $class, array $attributes): void
{
    asOwner($user, fn () => (new $class)->forceFill(['owner_id' => $user->id, ...$attributes])->save());
}

function reportHabit(array $schedule): string
{
    $id = test()->postJson('/api/v1/habits', ['name' => 'Habit', 'completion_type' => 'check', 'schedule' => $schedule])->assertCreated()->json('data.id');
    DB::table('habit_schedules')->where('habit_id', $id)->update(['effective_from' => '2026-11-01']);

    return $id;
}

function reportExpense(string $categoryName, string $amount, string $date): void
{
    $category = collect(test()->getJson('/api/v1/finance-categories?kind=expense')->json('data'))->firstWhere('name', $categoryName);
    test()->postJson('/api/v1/expenses', ['category_id' => $category['id'], 'amount' => $amount, 'local_date' => $date])->assertCreated();
}

/** US-120 AC1 seed: the week of Monday 2026-11-23, Manila, seen on Wednesday 2026-12-02. */
function seedReportWeek(User $user): void
{
    CarbonImmutable::setTestNow('2026-12-02T04:00:00Z');
    $week = fn (int $i) => CarbonImmutable::parse('2026-11-23')->addDays($i)->toDateString();
    $done = fn (string $habit, string $date) => ownRow($user, HabitCompletion::class, ['habit_id' => $habit, 'local_date' => $date, 'count' => 1, 'completed_at' => now()]);

    // Habits: 10 of 14. Daily 5/7; weekdays Mon–Fri 3/4 (Tuesday skipped; a Saturday tick is not scheduled);
    // 3 times a week, finished week, 2/3.
    $daily = reportHabit(['type' => 'daily']);
    foreach ([0, 1, 2, 4, 6] as $i) {
        $done($daily, $week($i));
    }
    $weekdays = reportHabit(['type' => 'weekdays', 'weekdays' => [1, 2, 3, 4, 5]]);
    foreach ([0, 2, 3, 5] as $i) {
        $done($weekdays, $week($i));
    }
    ownRow($user, HabitSkip::class, ['habit_id' => $weekdays, 'local_date' => $week(1)]);
    $weekly = reportHabit(['type' => 'times_per_week', 'times_per_week' => 3]);
    foreach ([1, 5] as $i) {
        $done($weekly, $week($i));
    }
    $done($daily, '2026-11-30'); // next week: not counted

    // Mood: 5 check-ins, 17 / 5 = 3.4. One the following Monday is outside the week.
    foreach ([3, 4, 3, 4, 3] as $i => $mood) {
        ownRow($user, MoodCheckin::class, ['mood' => $mood, 'occurred_at' => now(), 'local_date' => $week($i)]);
    }
    ownRow($user, MoodCheckin::class, ['mood' => 1, 'occurred_at' => now(), 'local_date' => '2026-11-30']);

    // Sleep: 420, 430, 440 minutes → 7 h 10 min average. Nights belong to their wake date.
    foreach ([420, 430, 440] as $i => $minutes) {
        $bed = CarbonImmutable::parse($week($i).'T15:00:00Z');
        ownRow($user, SleepLog::class, ['bed_at' => $bed, 'wake_at' => $bed->addMinutes($minutes), 'local_date' => $week($i + 1), 'quality' => 3]);
    }
    $bed = CarbonImmutable::parse('2026-11-29T15:00:00Z');
    ownRow($user, SleepLog::class, ['bed_at' => $bed, 'wake_at' => $bed->addHours(12), 'local_date' => '2026-11-30', 'quality' => 3]);

    // Water: goal 2000 ml; met on 4 days, 1999 ml on one day is not met.
    ownRow($user, WaterGoal::class, ['effective_from' => '2026-11-01', 'daily_goal_ml' => 2000]);
    foreach ([0, 1, 3, 6] as $i) {
        ownRow($user, WaterEntry::class, ['local_date' => $week($i), 'occurred_at' => now(), 'amount_ml' => 1000]);
        ownRow($user, WaterEntry::class, ['local_date' => $week($i), 'occurred_at' => now(), 'amount_ml' => 1000]);
    }
    ownRow($user, WaterEntry::class, ['local_date' => $week(2), 'occurred_at' => now(), 'amount_ml' => 1999]);

    // Spend 85.00: Food 60.00, Transport 25.00. Monday after is outside.
    reportExpense('Food', '40.00', $week(0));
    reportExpense('Food', '20.00', $week(6));
    reportExpense('Transport', '25.00', $week(3));
    reportExpense('Food', '99.00', '2026-11-30');

    // Journal: 3 entries in the week, one outside.
    foreach ([$week(0), $week(2), $week(6), '2026-11-30'] as $date) {
        test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => 'private words', 'entry_date' => $date])->assertCreated();
    }
}

it('reports exactly the seeded week (US-120 AC1)', function () {
    $user = member(['time_zone' => 'Asia/Manila', 'week_start' => 1, 'currency' => 'USD']);
    seedReportWeek($user);

    $data = $this->getJson('/api/v1/reports/weekly?week=2026-11-23')->assertOk()->json('data');

    expect($data['period'])->toBe(['key' => '2026-11-23', 'from' => '2026-11-23', 'to' => '2026-11-29', 'in_progress' => false, 'previous' => '2026-11-16', 'next' => '2026-11-30'])
        ->and($data['habits'])->toBe(['done' => 10, 'expected' => 14, 'percent' => 71, 'tracked' => 3])
        ->and($data['mood'])->toBe(['checkins' => 5, 'average' => '3.4'])
        ->and($data['sleep'])->toBe(['nights' => 3, 'average_minutes' => 430])
        ->and($data['water'])->toBe(['goal_met_days' => 4, 'days' => 7])
        ->and($data['journal'])->toBe(['entries' => 3])
        ->and($data['spending']['total_minor'])->toBe(8500)
        ->and($data['spending']['currency'])->toBe('USD')
        ->and(array_map(fn ($c) => [$c['name'], $c['amount_minor']], $data['spending']['categories']))->toBe([['Food', 6000], ['Transport', 2500]]);
    // Reconciliation: category lines add up to the total.
    expect(array_sum(array_column($data['spending']['categories'], 'amount_minor')))->toBe($data['spending']['total_minor']);
    // Descriptive only: nothing member-written reaches the report.
    expect(json_encode($data))->not->toContain('private words');
});

it('omits hidden areas from the report (US-120 AC2, FR-CORE-011)', function () {
    $user = member(['time_zone' => 'Asia/Manila', 'week_start' => 1, 'currency' => 'USD']);
    seedReportWeek($user);
    $this->putJson('/api/v1/me/modules', ['visible_modules' => ['self_care', 'habits', 'journal']])->assertOk();
    expect($this->getJson('/api/v1/reports/weekly?week=2026-11-23')->json('data'))->toHaveKey('spending', null)->not->toHaveKey('spending.total_minor');

    $this->putJson('/api/v1/me/modules', ['visible_modules' => ['money']])->assertOk();
    $data = $this->getJson('/api/v1/reports/weekly?week=2026-11-23')->json('data');
    expect([$data['habits'], $data['mood'], $data['sleep'], $data['water'], $data['journal']])->toBe([null, null, null, null, null])
        ->and($data['spending']['total_minor'])->toBe(8500);
});

it('builds a calendar-month report that matches the finance summary (EC-19)', function () {
    $user = member(['time_zone' => 'Asia/Manila', 'week_start' => 1, 'currency' => 'USD']);
    seedReportWeek($user);

    $month = $this->getJson('/api/v1/reports/monthly?month=2026-11')->assertOk()->json('data');
    $finance = $this->getJson('/api/v1/finance/summary?month=2026-11')->json('data.spending');
    expect($month['period'])->toMatchArray(['key' => '2026-11', 'from' => '2026-11-01', 'to' => '2026-11-30', 'in_progress' => false, 'next' => '2026-12'])
        ->and($month['spending']['total_minor'])->toBe($finance['total_minor'])->toBe(8500 + 9900)
        ->and($month['mood']['checkins'])->toBe(6)
        ->and($month['journal']['entries'])->toBe(4)
        ->and($month['water']['days'])->toBe(30);

    // The current month is in progress and counts days only up to today.
    $current = $this->getJson('/api/v1/reports/monthly')->assertOk()->json('data');
    expect($current['period'])->toMatchArray(['key' => '2026-12', 'in_progress' => true, 'next' => null])
        ->and($current['water']['days'])->toBe(2);
});

it('handles leap February and refuses future or misaligned periods', function () {
    member(['time_zone' => 'Asia/Manila', 'week_start' => 1, 'currency' => 'USD']);
    CarbonImmutable::setTestNow('2028-03-02T04:00:00Z');
    reportExpense('Food', '1.00', '2028-02-29');
    reportExpense('Food', '2.00', '2028-03-01');
    $feb = $this->getJson('/api/v1/reports/monthly?month=2028-02')->assertOk()->json('data');
    expect($feb['period']['to'])->toBe('2028-02-29')->and($feb['spending']['total_minor'])->toBe(100);

    expectError($this->getJson('/api/v1/reports/monthly?month=2028-04'), 422, 'future_period');
    expectError($this->getJson('/api/v1/reports/monthly?month=2028-13'), 422, 'validation_failed');
    expectError($this->getJson('/api/v1/reports/weekly?week=2028-03-08'), 422, 'not_week_start'); // a Wednesday
    expectError($this->getJson('/api/v1/reports/weekly?week=2028-03-13'), 422, 'future_period');
    expectError($this->getJson('/api/v1/reports/weekly?week=2028-02-30'), 422, 'validation_failed');
});

it('uses the member time zone and first day of week for "this week" (timezone boundary)', function () {
    // 16:30 UTC on Sunday 29 November is already Monday 30 November in Manila, still Sunday in New York.
    CarbonImmutable::setTestNow('2026-11-29T16:30:00Z');
    member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    expect($this->getJson('/api/v1/reports/weekly')->json('data.period.key'))->toBe('2026-11-30');

    member(['time_zone' => 'America/New_York', 'week_start' => 1]);
    expect($this->getJson('/api/v1/reports/weekly')->json('data.period.key'))->toBe('2026-11-23');

    // A Sunday-first member: the week containing Sunday 29 November starts that day.
    member(['time_zone' => 'America/New_York', 'week_start' => 7]);
    $data = $this->getJson('/api/v1/reports/weekly')->json('data');
    expect($data['period'])->toMatchArray(['key' => '2026-11-29', 'to' => '2026-12-05', 'in_progress' => true, 'next' => null]);
    expectError($this->getJson('/api/v1/reports/weekly?week=2026-11-23'), 422, 'not_week_start');
});

it('does not expect today until it is done, and counts a times-per-week habit early once met', function () {
    $user = member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    CarbonImmutable::setTestNow('2026-12-02T04:00:00Z'); // Wednesday
    $daily = reportHabit(['type' => 'daily']);
    $weekly = reportHabit(['type' => 'times_per_week', 'times_per_week' => 2]);
    foreach (['2026-11-30', '2026-12-01'] as $d) {
        ownRow($user, HabitCompletion::class, ['habit_id' => $weekly, 'local_date' => $d, 'count' => 1, 'completed_at' => now()]);
    }
    ownRow($user, HabitCompletion::class, ['habit_id' => $daily, 'local_date' => '2026-11-30', 'count' => 1, 'completed_at' => now()]);

    // Daily: Mon done, Tue missed, Wed (today) open → 1 of 2. Weekly target 2 already met → 2 of 2.
    expect($this->getJson('/api/v1/reports/weekly')->json('data.habits'))->toBe(['done' => 3, 'expected' => 4, 'percent' => 75, 'tracked' => 2]);

    ownRow($user, HabitCompletion::class, ['habit_id' => $daily, 'local_date' => '2026-12-02', 'count' => 1, 'completed_at' => now()]);
    expect($this->getJson('/api/v1/reports/weekly')->json('data.habits'))->toBe(['done' => 4, 'expected' => 5, 'percent' => 80, 'tracked' => 2]);
});

it('reports nothing from another member', function () {
    $a = member(['time_zone' => 'Asia/Manila', 'week_start' => 1, 'currency' => 'USD']);
    seedReportWeek($a);

    member(['time_zone' => 'Asia/Manila', 'week_start' => 1, 'currency' => 'USD']);
    $data = $this->getJson('/api/v1/reports/weekly?week=2026-11-23')->assertOk()->json('data');
    expect($data['habits'])->toBe(['done' => 0, 'expected' => 0, 'percent' => null, 'tracked' => 0])
        ->and($data['mood'])->toBe(['checkins' => 0, 'average' => null])
        ->and($data['sleep'])->toBe(['nights' => 0, 'average_minutes' => null])
        ->and($data['spending']['total_minor'])->toBe(0)
        ->and($data['journal']['entries'])->toBe(0);
});

it('needs sign-in', function () {
    expectError($this->getJson('/api/v1/reports/weekly'), 401, 'unauthenticated');
    expectError($this->getJson('/api/v1/reports/monthly'), 401, 'unauthenticated');
});

it('rounds the mood average half up to one decimal with integers only', function () {
    expect(PeriodReport::tenths(17, 5))->toBe('3.4')
        ->and(PeriodReport::tenths(7, 2))->toBe('3.5')
        ->and(PeriodReport::tenths(10, 3))->toBe('3.3')   // 3.333…
        ->and(PeriodReport::tenths(11, 3))->toBe('3.7')   // 3.666…
        ->and(PeriodReport::tenths(1, 4))->toBe('0.3')    // 0.25 → half up
        ->and(PeriodReport::tenths(5, 1))->toBe('5.0');
});
