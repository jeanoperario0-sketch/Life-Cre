<?php

use App\Domain\Habits\Models\Habit;
use App\Domain\Notifications\Reminders\DispatchDueReminders;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Phase 08 — habits. FR-HAB-001..006, ADR-0018, docs/architecture/08-planning-rules.md §1. 2026-12-02 is a Wednesday. */
afterEach(fn () => CarbonImmutable::setTestNow());

function newHabit(array $overrides = []): array
{
    return test()->postJson('/api/v1/habits', [
        'name' => 'Read 20 pages', 'completion_type' => 'check', 'schedule' => ['type' => 'daily'], ...$overrides,
    ])->assertCreated()->json('data');
}

function habitAt(string $utc): void
{
    CarbonImmutable::setTestNow($utc);
}

it('creates check and count habits with a schedule starting today (US-050)', function () {
    member(['time_zone' => 'Asia/Manila']);
    habitAt('2026-12-01T17:30:00Z'); // 01:30 on 2 Dec in Manila
    $habit = newHabit(['schedule' => ['type' => 'weekdays', 'weekdays' => [1, 3, 5]]]);
    expect($habit['schedule'])->toBe(['type' => 'weekdays', 'weekdays' => [1, 3, 5], 'times_per_week' => null, 'effective_from' => '2026-12-02'])
        ->and($habit['day'])->toBe(['date' => '2026-12-02', 'scheduled' => true, 'status' => 'pending', 'count' => 0])
        ->and($habit['stats'])->toBe(['streak_unit' => 'days', 'current_streak' => 0, 'longest_streak' => 0, 'rate_7' => null, 'rate_30' => null])
        ->and($habit['position'])->toBe(0);

    $water = newHabit(['name' => 'Glasses of water', 'completion_type' => 'count', 'daily_target' => 8]);
    expect($water['daily_target'])->toBe(8)->and($water['position'])->toBe(1);
});

it('validates names, targets and schedules with field messages', function () {
    member();
    expectError($this->postJson('/api/v1/habits', ['name' => ' ', 'completion_type' => 'check', 'schedule' => ['type' => 'daily']]), 422, 'validation_failed')
        ->assertJsonPath('error.fields.name.0', 'Give the habit a name.');
    expectError($this->postJson('/api/v1/habits', ['name' => 'Water', 'completion_type' => 'count', 'schedule' => ['type' => 'daily']]), 422, 'validation_failed')
        ->assertJsonPath('error.fields.daily_target.0', 'Set a daily target from 1 to 99.');
    expectError($this->postJson('/api/v1/habits', ['name' => 'Run', 'completion_type' => 'check', 'schedule' => ['type' => 'weekdays', 'weekdays' => []]]), 422, 'validation_failed');
    expectError($this->postJson('/api/v1/habits', ['name' => 'Run', 'completion_type' => 'check', 'schedule' => ['type' => 'times_per_week', 'times_per_week' => 8]]), 422, 'validation_failed')
        ->assertJsonPath('error.fields', fn ($f) => $f['schedule.times_per_week'][0] === 'Choose how many times per week, from 1 to 7.');
    expectError($this->postJson('/api/v1/habits', ['name' => 'Run', 'completion_type' => 'check', 'schedule' => ['type' => 'weekdays', 'weekdays' => [0, 8]]]), 422, 'validation_failed');
});

it('sets completion idempotently, undoes it, and tracks count habits as partial (FR-HAB-002, NFR-REL-002)', function () {
    member(['time_zone' => 'Asia/Manila']);
    habitAt('2026-12-02T01:00:00Z');
    $habit = newHabit();
    $first = $this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-12-02")->assertOk()->json('data');
    $again = $this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-12-02")->assertOk()->json('data');
    expect($first['day']['status'])->toBe('done')->and($again['day'])->toBe($first['day'])
        ->and($again['stats']['current_streak'])->toBe(1)
        ->and(DB::table('habit_completions')->count())->toBe(1);
    expectError($this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-12-02", ['count' => 3]), 422, 'validation_failed');

    $this->deleteJson("/api/v1/habits/{$habit['id']}/completions/2026-12-02")->assertOk()->assertJsonPath('data.day.status', 'pending');
    $this->deleteJson("/api/v1/habits/{$habit['id']}/completions/2026-12-02")->assertOk(); // undo twice is harmless

    $water = newHabit(['name' => 'Water', 'completion_type' => 'count', 'daily_target' => 8]);
    $this->putJson("/api/v1/habits/{$water['id']}/completions/2026-12-02", ['count' => 3])->assertOk()
        ->assertJsonPath('data.day.status', 'partial')->assertJsonPath('data.day.count', 3);
    $this->putJson("/api/v1/habits/{$water['id']}/completions/2026-12-02", ['count' => 8])->assertOk()
        ->assertJsonPath('data.day.status', 'done');
});

it('uses the member local date at time-zone boundaries (ADR-0006, EC-03)', function () {
    member(['time_zone' => 'Pacific/Auckland']);
    habitAt('2026-12-01T10:30:00Z'); // 23:30 on 1 Dec in Auckland (UTC+13)
    $habit = newHabit();
    expect($habit['day']['date'])->toBe('2026-12-01');
    habitAt('2026-12-01T11:30:00Z'); // 00:30 on 2 Dec in Auckland, still 1 Dec in UTC
    $this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-12-02")->assertOk()->assertJsonPath('data.day.status', 'done');
    expectError($this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-12-04"), 422, 'future_date');
    expectError($this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-11-30"), 422, 'before_habit_start');
});

it('enforces the backfill window and records backfilled days in streaks (FR-HAB-002, P-07)', function () {
    member(['time_zone' => 'UTC']);
    habitAt('2026-11-20T08:00:00Z');
    $habit = newHabit();
    habitAt('2026-12-02T08:00:00Z');
    foreach (['2026-11-29', '2026-11-30', '2026-12-01'] as $d) {
        $this->putJson("/api/v1/habits/{$habit['id']}/completions/{$d}")->assertOk();
    }
    $this->getJson("/api/v1/habits/{$habit['id']}")->assertJsonPath('data.stats.current_streak', 3);
    expectError($this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-11-24"), 422, 'outside_backfill_window');
});

it('makes a skip neutral and mutually exclusive with a completion (ADR-0018)', function () {
    member(['time_zone' => 'UTC']);
    habitAt('2026-11-28T08:00:00Z');
    $habit = newHabit();
    habitAt('2026-12-02T08:00:00Z');
    foreach (['2026-11-28', '2026-11-30', '2026-12-01'] as $d) {
        $this->putJson("/api/v1/habits/{$habit['id']}/completions/{$d}")->assertOk();
    }
    $this->getJson("/api/v1/habits/{$habit['id']}")->assertJsonPath('data.stats.current_streak', 2);
    $skipped = $this->putJson("/api/v1/habits/{$habit['id']}/skips/2026-11-29")->assertOk()->json('data');
    expect($skipped['day'])->toMatchArray(['date' => '2026-11-29', 'status' => 'skipped'])
        ->and($skipped['stats']['current_streak'])->toBe(3)
        ->and($skipped['stats']['rate_7'])->toBe(100);
    $this->putJson("/api/v1/habits/{$habit['id']}/skips/2026-11-29")->assertOk(); // idempotent
    expect(DB::table('habit_skips')->count())->toBe(1);

    expectError($this->putJson("/api/v1/habits/{$habit['id']}/skips/2026-11-30"), 409, 'habit_day_completed');
    // Completing a skipped day replaces the skip.
    $this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-11-29")->assertOk()->assertJsonPath('data.day.status', 'done');
    expect(DB::table('habit_skips')->count())->toBe(0);
    $this->putJson("/api/v1/habits/{$habit['id']}/skips/2026-12-02")->assertOk();
    $this->deleteJson("/api/v1/habits/{$habit['id']}/skips/2026-12-02")->assertOk()->assertJsonPath('data.day.status', 'pending');
});

it('refuses skips on unscheduled days and on times-per-week habits', function () {
    member(['time_zone' => 'UTC']);
    habitAt('2026-11-30T08:00:00Z');
    $weekdays = newHabit(['schedule' => ['type' => 'weekdays', 'weekdays' => [1, 3, 5]]]);
    habitAt('2026-12-02T08:00:00Z');
    expectError($this->putJson("/api/v1/habits/{$weekdays['id']}/skips/2026-12-01"), 422, 'not_scheduled');
    $weekly = newHabit(['schedule' => ['type' => 'times_per_week', 'times_per_week' => 3]]);
    expectError($this->putJson("/api/v1/habits/{$weekly['id']}/skips/2026-12-02"), 422, 'skip_not_supported');
    expect($weekly['week'])->toBe(['done' => 0, 'target' => 3])->and($weekly['stats']['streak_unit'])->toBe('weeks');
});

it('applies a schedule change from today and keeps past days on the old schedule (FR-HAB-004, US-054)', function () {
    member(['time_zone' => 'UTC']);
    habitAt('2026-11-28T08:00:00Z'); // Saturday
    $habit = newHabit();
    $this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-11-28")->assertOk();
    habitAt('2026-12-02T08:00:00Z');
    $changed = $this->putJson("/api/v1/habits/{$habit['id']}/schedule", ['type' => 'weekdays', 'weekdays' => [1, 2, 3, 4, 5]])->assertOk()->json('data');
    expect($changed['schedule']['effective_from'])->toBe('2026-12-02');
    // A second change the same day replaces today's row.
    $this->putJson("/api/v1/habits/{$habit['id']}/schedule", ['type' => 'weekdays', 'weekdays' => [3]])->assertOk()
        ->assertJsonPath('data.schedule.weekdays', [3]);
    expect(DB::table('habit_schedules')->where('habit_id', $habit['id'])->count())->toBe(2);
    $history = collect($this->getJson("/api/v1/habits/{$habit['id']}/history?days=7")->assertOk()->json('data'))->keyBy('date');
    expect($history['2026-11-28']['status'])->toBe('done')
        ->and($history['2026-11-29']['status'])->toBe('missed')   // old daily rule still applies to the past
        ->and($history['2026-11-26']['status'])->toBe('not_tracked')
        ->and($history['2026-12-02']['status'])->toBe('pending');
});

it('hides streak numbers when the member turns them off, keeping rates (ADR-0018)', function () {
    $user = member(['time_zone' => 'UTC']);
    habitAt('2026-12-01T08:00:00Z');
    $habit = newHabit();
    $this->putJson("/api/v1/habits/{$habit['id']}/completions/2026-12-01")->assertOk();
    habitAt('2026-12-02T08:00:00Z');
    $this->patchJson('/api/v1/me', ['show_streaks' => false, 'version' => $user->fresh()->version])->assertOk()->assertJsonPath('data.show_streaks', false);
    $this->actingAs($user->fresh()); // each real request loads the member again
    $this->getJson("/api/v1/habits/{$habit['id']}")->assertJsonPath('data.stats.current_streak', null)
        ->assertJsonPath('data.stats.longest_streak', null)->assertJsonPath('data.stats.rate_7', 100);
});

it('archives, restores, reorders and deletes habits with their history (FR-HAB-005, 006)', function () {
    member(['time_zone' => 'UTC']);
    habitAt('2026-12-02T08:00:00Z');
    $a = newHabit(['name' => 'A']);
    $b = newHabit(['name' => 'B']);
    $c = newHabit(['name' => 'C']);
    $this->putJson('/api/v1/habits/order', ['habit_ids' => [$c['id'], $a['id'], $b['id']]])->assertNoContent();
    expect(collect($this->getJson('/api/v1/habits')->json('data'))->pluck('name')->all())->toBe(['C', 'A', 'B']);
    expectError($this->putJson('/api/v1/habits/order', ['habit_ids' => [$c['id'], $a['id']]]), 422, 'invalid_habit_order');

    $this->putJson("/api/v1/habits/{$a['id']}/completions/2026-12-02")->assertOk();
    $this->postJson("/api/v1/habits/{$a['id']}/archive")->assertOk()->assertJsonPath('data.archived_at', fn ($v) => $v !== null);
    expect(collect($this->getJson('/api/v1/habits')->json('data'))->pluck('name')->all())->toBe(['C', 'B'])
        ->and(collect($this->getJson('/api/v1/habits?archived=1')->json('data'))->pluck('name')->all())->toBe(['A']);
    expectError($this->putJson("/api/v1/habits/{$a['id']}/completions/2026-12-01"), 409, 'habit_archived');
    $restored = $this->postJson("/api/v1/habits/{$a['id']}/restore")->assertOk()->json('data');
    expect($restored['archived_at'])->toBeNull()->and($restored['day']['status'])->toBe('done')->and($restored['position'])->toBe(3);

    $this->deleteJson("/api/v1/habits/{$a['id']}")->assertNoContent();
    expect(DB::table('habit_completions')->count())->toBe(0)->and(DB::table('habit_schedules')->where('habit_id', $a['id'])->count())->toBe(0);
    expectError($this->getJson("/api/v1/habits/{$a['id']}"), 404, 'not_found');
});

it('updates names with version checks and keeps the completion type fixed', function () {
    member();
    $habit = newHabit(['name' => 'Water', 'completion_type' => 'count', 'daily_target' => 8]);
    $this->patchJson("/api/v1/habits/{$habit['id']}", ['name' => 'Glasses of water', 'daily_target' => 6, 'version' => 1])->assertOk()
        ->assertJsonPath('data.name', 'Glasses of water')->assertJsonPath('data.daily_target', 6)->assertJsonPath('data.version', 2);
    expectError($this->patchJson("/api/v1/habits/{$habit['id']}", ['name' => 'Old', 'version' => 1]), 409, 'version_conflict')
        ->assertJsonPath('error.current.name', 'Glasses of water');
    expectError($this->patchJson("/api/v1/habits/{$habit['id']}", ['name' => 'X', 'completion_type' => 'check', 'version' => 2]), 422, 'validation_failed');
});

it('lists habits due today on the Today summary, with skips not counted as due (FR-CORE-012)', function () {
    member(['time_zone' => 'Asia/Manila']);
    habitAt('2026-12-02T00:30:00Z'); // 08:30 Wednesday in Manila
    $read = newHabit();
    $off = newHabit(['name' => 'Long run', 'schedule' => ['type' => 'weekdays', 'weekdays' => [6]]]);
    $water = newHabit(['name' => 'Water', 'completion_type' => 'count', 'daily_target' => 8]);
    $stretch = newHabit(['name' => 'Stretch']);
    $this->putJson("/api/v1/habits/{$read['id']}/reminders", ['times' => ['19:00', '07:30']])->assertOk();
    $this->putJson("/api/v1/habits/{$read['id']}/completions/2026-12-02")->assertOk();
    $this->putJson("/api/v1/habits/{$water['id']}/completions/2026-12-02", ['count' => 3])->assertOk();
    $this->putJson("/api/v1/habits/{$stretch['id']}/skips/2026-12-02")->assertOk();

    $today = $this->getJson('/api/v1/dashboard/today')->assertOk()->json('data.habits');
    expect($today['due_count'])->toBe(2)->and($today['completed_count'])->toBe(1)
        ->and(collect($today['items'])->pluck('status', 'name')->all())->toBe(['Read 20 pages' => 'done', 'Water' => 'partial', 'Stretch' => 'skipped'])
        ->and($today['items'][0]['scheduled_time'])->toBe('07:30')
        ->and(collect($today['items'])->pluck('id'))->not->toContain($off['id']);

    $this->putJson('/api/v1/me/modules', ['visible_modules' => ['self_care', 'journal', 'money']])->assertOk();
    $this->getJson('/api/v1/dashboard/today')->assertJsonPath('data.habits', null);
});

it('sends one generic habit reminder and skips it when the day is done or skipped (FR-NOT-002, 006, 007)', function () {
    $user = member(['time_zone' => 'Asia/Manila']);
    habitAt('2026-12-02T00:00:00Z');
    $habit = newHabit(['name' => 'Private habit name']);
    $this->putJson("/api/v1/habits/{$habit['id']}/reminders", ['times' => ['20:00']])->assertOk()->assertJsonPath('data.reminder_times', ['20:00']);
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-02 12:00:00');

    CarbonImmutable::setTestNow('2026-12-02T12:00:30Z');
    expect(app(DispatchDueReminders::class)(CarbonImmutable::now()))->toBe(1);
    $note = DB::table('notifications')->where('owner_id', $user->id)->sole();
    expect($note->category)->toBe('habit_reminder')->and($note->message_key)->toBe('habit_reminder.generic')
        ->and(json_encode($note))->not->toContain('Private habit name');

    // Next day: skip the day first, so the reminder is not sent.
    CarbonImmutable::setTestNow('2026-12-03T01:00:00Z');
    $this->putJson("/api/v1/habits/{$habit['id']}/skips/2026-12-03")->assertOk();
    CarbonImmutable::setTestNow('2026-12-03T12:00:30Z');
    app(DispatchDueReminders::class)(CarbonImmutable::now());
    expect(DB::table('reminder_deliveries')->orderByDesc('scheduled_for')->value('skip_reason'))->toBe('already_satisfied')
        ->and(DB::table('notifications')->count())->toBe(1);
});

it('follows schedule days for reminders, pauses them when archived and removes them on delete', function () {
    member(['time_zone' => 'UTC']);
    habitAt('2026-12-02T08:00:00Z'); // Wednesday
    $habit = newHabit(['schedule' => ['type' => 'weekdays', 'weekdays' => [5]]]);
    $this->putJson("/api/v1/habits/{$habit['id']}/reminders", ['times' => ['09:00']])->assertOk();
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-04 09:00:00');
    $this->putJson("/api/v1/habits/{$habit['id']}/schedule", ['type' => 'daily'])->assertOk();
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-02 09:00:00');
    $this->postJson("/api/v1/habits/{$habit['id']}/archive")->assertOk();
    expect(DB::table('reminder_rules')->value('is_enabled'))->toBeFalse();
    $this->postJson("/api/v1/habits/{$habit['id']}/restore")->assertOk();
    expect(DB::table('reminder_rules')->value('is_enabled'))->toBeTrue();
    $this->deleteJson("/api/v1/habits/{$habit['id']}")->assertNoContent();
    expect(DB::table('reminder_rules')->count())->toBe(0);
});

it('never lets one member read or change another member habit (NFR-SEC-004)', function () {
    member();
    $habit = newHabit();
    $other = member();
    foreach ([
        ['getJson', "/api/v1/habits/{$habit['id']}"],
        ['getJson', "/api/v1/habits/{$habit['id']}/history"],
        ['patchJson', "/api/v1/habits/{$habit['id']}", ['name' => 'Mine', 'version' => 1]],
        ['putJson', "/api/v1/habits/{$habit['id']}/completions/".CarbonImmutable::now($other->time_zone)->toDateString()],
        ['putJson', "/api/v1/habits/{$habit['id']}/skips/".CarbonImmutable::now($other->time_zone)->toDateString()],
        ['putJson', "/api/v1/habits/{$habit['id']}/schedule", ['type' => 'daily']],
        ['postJson', "/api/v1/habits/{$habit['id']}/archive"],
        ['deleteJson', "/api/v1/habits/{$habit['id']}"],
    ] as $case) {
        [$method, $url, $body] = $case + [2 => []];
        expectError($this->{$method}($url, $body), 404, 'not_found');
    }
    expect($this->getJson('/api/v1/habits')->json('data'))->toBe([]);
    expectError($this->putJson('/api/v1/habits/order', ['habit_ids' => [$habit['id']]]), 422, 'invalid_habit_order');
    expect(Habit::query()->withoutGlobalScopes()->count())->toBe(1);
});

it('fires a habit reminder set inside the spring-forward gap at the jump, once (EC-02)', function () {
    member(['time_zone' => 'America/New_York']);
    habitAt('2027-03-13T15:00:00Z'); // Saturday 10:00 EST
    $habit = newHabit();
    $this->putJson("/api/v1/habits/{$habit['id']}/reminders", ['times' => ['02:30']])->assertOk();
    // 14 Mar 2027: 02:00 EST jumps to 03:00 EDT, so 02:30 does not exist; it fires at the jump (07:00Z).
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2027-03-14 07:00:00');
    CarbonImmutable::setTestNow('2027-03-14T07:00:30Z');
    expect(app(DispatchDueReminders::class)(CarbonImmutable::now()))->toBe(1);
    // The next day is back to 02:30 EDT (06:30Z).
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2027-03-15 06:30:00');
});

it('lists habits with the same number of queries for 2 or 12 habits (Phase 13, no N+1)', function () {
    member();
    $count = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        test()->getJson('/api/v1/habits')->assertOk();
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    };
    $a = newHabit(['name' => 'A']);
    test()->putJson("/api/v1/habits/{$a['id']}/reminders", ['times' => ['08:00']])->assertOk();
    newHabit(['name' => 'B']);
    $two = $count();
    foreach (range(1, 10) as $i) {
        $h = newHabit(['name' => "Habit {$i}"]);
        test()->putJson("/api/v1/habits/{$h['id']}/reminders", ['times' => ['09:00']])->assertOk();
    }
    $list = test()->getJson('/api/v1/habits')->assertOk()->json('data');

    expect($count())->toBe($two)
        ->and($list)->toHaveCount(12)
        ->and($list[0]['reminder_times'])->toBe(['08:00'])
        ->and($list[1]['reminder_times'])->toBe([]);
});
