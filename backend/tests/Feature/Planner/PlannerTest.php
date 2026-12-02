<?php

use App\Domain\Notifications\Reminders\DispatchDueReminders;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Phase 08 — routine blocks, events, daily planner, calendar. FR-PLAN-002..004, US-071..073. 2026-12-02 is a Wednesday. */
afterEach(fn () => CarbonImmutable::setTestNow());

function newBlock(array $o = []): array
{
    return test()->postJson('/api/v1/routine-blocks', ['name' => 'Deep work', 'start_time' => '09:00', 'end_time' => '12:00', 'weekdays' => [1, 2, 3, 4, 5], ...$o])->assertCreated()->json('data');
}

function newEvent(array $o = []): array
{
    return test()->postJson('/api/v1/events', ['title' => 'Yoga', 'starts_at' => '2026-12-07T09:00:00Z', 'ends_at' => '2026-12-07T10:00:00Z', 'recurrence' => 'weekly', ...$o])->assertCreated()->json('data');
}

function dayView(string $date): array
{
    return test()->getJson("/api/v1/planner/day?date={$date}")->assertOk()->json('data');
}

it('shows a weekday block Monday to Friday only (US-072 AC1)', function () {
    member(['time_zone' => 'UTC']);
    $block = newBlock(['life_area' => 'Work']);
    expect($block)->toMatchArray(['weekdays' => [1, 2, 3, 4, 5], 'crosses_midnight' => false, 'reminder' => false]);
    expect(dayView('2026-12-04')['blocks'][0]['name'])->toBe('Deep work')  // Friday
        ->and(dayView('2026-12-05')['blocks'])->toBe([]);                  // Saturday
});

it('shows a block crossing midnight on both days it touches (US-072 AC2)', function () {
    member(['time_zone' => 'UTC']);
    $block = newBlock(['name' => 'Sleep', 'start_time' => '23:00', 'end_time' => '07:00', 'weekdays' => [5]]);
    expect($block['crosses_midnight'])->toBeTrue();
    expect(dayView('2026-12-04')['blocks'])->toHaveCount(1)
        ->and(dayView('2026-12-04')['blocks'][0]['continues_from_previous_day'])->toBeFalse()
        ->and(dayView('2026-12-05')['blocks'][0])->toMatchArray(['name' => 'Sleep', 'continues_from_previous_day' => true])
        ->and(dayView('2026-12-06')['blocks'])->toBe([]);
});

it('rejects a block whose end equals its start (US-072 AC3)', function () {
    member();
    expectError($this->postJson('/api/v1/routine-blocks', ['name' => 'X', 'start_time' => '09:00', 'end_time' => '09:00', 'weekdays' => [1]]), 422, 'validation_failed')
        ->assertJsonPath('error.fields.end_time.0', 'The end time must differ from the start time.');
    expectError($this->postJson('/api/v1/routine-blocks', ['name' => 'X', 'start_time' => '09:00', 'end_time' => '10:00', 'weekdays' => []]), 422, 'validation_failed');
});

it('reminds at a block start on its days and follows edits and archive', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-02T00:00:00Z'); // Wed 08:00 Manila
    $block = newBlock();
    $this->putJson("/api/v1/routine-blocks/{$block['id']}/reminder", ['enabled' => true])->assertOk()->assertJsonPath('data.reminder', true);
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-02 01:00:00');
    $this->patchJson("/api/v1/routine-blocks/{$block['id']}", ['name' => 'Deep work', 'start_time' => '10:00', 'end_time' => '12:00', 'weekdays' => [1, 2, 3, 4, 5], 'version' => 1])->assertOk();
    expect(DB::table('reminder_rules')->value('local_time'))->toStartWith('10:00');
    CarbonImmutable::setTestNow('2026-12-02T02:00:10Z');
    expect(app(DispatchDueReminders::class)(CarbonImmutable::now()))->toBe(1);
    expect(DB::table('notifications')->value('message_key'))->toBe('routine_block.starting');
    $this->postJson("/api/v1/routine-blocks/{$block['id']}/archive")->assertOk();
    expect(DB::table('reminder_rules')->value('is_enabled'))->toBeFalse();
    $this->deleteJson("/api/v1/routine-blocks/{$block['id']}")->assertNoContent();
    expect(DB::table('reminder_rules')->count())->toBe(0);
});

it('changes one occurrence with "this event" and leaves the others (US-073 AC1)', function () {
    member(['time_zone' => 'UTC']);
    $event = newEvent();
    $this->patchJson("/api/v1/events/{$event['id']}", [
        'title' => 'Yoga (moved)', 'starts_at' => '2026-12-14T18:00:00Z', 'ends_at' => '2026-12-14T19:00:00Z',
        'version' => 1, 'scope' => 'this', 'occurrence_date' => '2026-12-14',
    ])->assertOk();
    $events = collect($this->getJson('/api/v1/calendar?from=2026-12-07&to=2026-12-27')->json('data.events'));
    expect($events->map(fn ($e) => [$e['occurrence_date'], $e['title'], $e['starts_at']])->all())->toBe([
        ['2026-12-07', 'Yoga', '2026-12-07T09:00:00Z'],
        ['2026-12-14', 'Yoga (moved)', '2026-12-14T18:00:00Z'],
        ['2026-12-21', 'Yoga', '2026-12-21T09:00:00Z'],
    ]);
    // Cancel just one.
    $this->deleteJson("/api/v1/events/{$event['id']}?scope=this&occurrence_date=2026-12-21")->assertNoContent();
    expect(collect($this->getJson('/api/v1/calendar?from=2026-12-07&to=2026-12-27')->json('data.events'))->pluck('occurrence_date')->all())->toBe(['2026-12-07', '2026-12-14']);
    expectError($this->patchJson("/api/v1/events/{$event['id']}", ['title' => 'X', 'starts_at' => '2026-12-15T09:00:00Z', 'ends_at' => '2026-12-15T10:00:00Z', 'version' => 3, 'scope' => 'this', 'occurrence_date' => '2026-12-15']), 422, 'not_an_occurrence');
});

it('splits the series with "this and following" from the third occurrence (US-073 AC2)', function () {
    member(['time_zone' => 'UTC']);
    $event = newEvent();
    $this->patchJson("/api/v1/events/{$event['id']}", ['title' => 'Yoga', 'starts_at' => '2026-12-28T09:00:00Z', 'ends_at' => '2026-12-28T10:00:00Z', 'version' => 1, 'scope' => 'this', 'occurrence_date' => '2026-12-28'])->assertOk();
    $next = $this->patchJson("/api/v1/events/{$event['id']}", [
        'title' => 'Evening yoga', 'starts_at' => '2026-12-21T18:00:00Z', 'ends_at' => '2026-12-21T19:30:00Z', 'recurrence' => 'weekly',
        'version' => 2, 'scope' => 'following', 'occurrence_date' => '2026-12-21',
    ])->assertOk()->json('data');
    expect($next['previous_event_id'])->toBe($event['id'])->and($next['id'])->not->toBe($event['id']);
    expect($this->getJson("/api/v1/events/{$event['id']}")->json('data.recurrence_until'))->toBe('2026-12-20');
    $events = collect($this->getJson('/api/v1/calendar?from=2026-12-07&to=2027-01-04')->json('data.events'));
    expect($events->map(fn ($e) => [$e['occurrence_date'], $e['title'], substr($e['starts_at'], 11, 5)])->all())->toBe([
        ['2026-12-07', 'Yoga', '09:00'],
        ['2026-12-14', 'Yoga', '09:00'],
        ['2026-12-21', 'Evening yoga', '18:00'],
        ['2026-12-28', 'Evening yoga', '18:00'],
        ['2027-01-04', 'Evening yoga', '18:00'],
    ]);
    expect(DB::table('event_exceptions')->count())->toBe(0); // the 28 Dec change belonged to the old series
});

it('keeps a weekly local time across DST for the member zone (EC-02)', function () {
    member(['time_zone' => 'America/New_York']);
    $event = newEvent(['starts_at' => '2027-03-01T14:00:00Z', 'ends_at' => '2027-03-01T15:00:00Z']); // 09:00 EST
    expect($event['time_zone'])->toBe('America/New_York');
    $starts = collect($this->getJson('/api/v1/calendar?from=2027-03-01&to=2027-03-21')->json('data.events'))->pluck('starts_at')->all();
    expect($starts)->toBe(['2027-03-01T14:00:00Z', '2027-03-08T14:00:00Z', '2027-03-15T13:00:00Z']);
});

it('validates events and calendar ranges', function () {
    member();
    expectError($this->postJson('/api/v1/events', ['title' => 'X', 'starts_at' => '2026-12-07T10:00:00Z', 'ends_at' => '2026-12-07T09:00:00Z']), 422, 'validation_failed')
        ->assertJsonPath('error.fields.ends_at.0', 'The event must end after it starts.');
    expectError($this->postJson('/api/v1/events', ['title' => 'X', 'is_all_day' => true, 'start_date' => '2026-12-07', 'end_date' => '2026-12-06']), 422, 'validation_failed');
    expectError($this->postJson('/api/v1/events', ['title' => 'X', 'starts_at' => '2026-12-07T09:00:00Z', 'ends_at' => '2026-12-07T10:00:00Z', 'recurrence' => 'weekly', 'recurrence_until' => '2026-12-01']), 422, 'validation_failed');
    expectError($this->getJson('/api/v1/calendar?from=2026-12-01&to=2027-02-01'), 422, 'validation_failed');
    $allDay = $this->postJson('/api/v1/events', ['title' => 'Holiday', 'is_all_day' => true, 'start_date' => '2026-12-24', 'end_date' => '2026-12-26'])->assertCreated()->json('data');
    expect($allDay)->toMatchArray(['is_all_day' => true, 'start_date' => '2026-12-24', 'end_date' => '2026-12-26', 'starts_at' => null]);
});

it('groups one date in the planner, with overdue only on today (US-071)', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-02T01:00:00Z'); // Wed 09:00 Manila
    $this->postJson('/api/v1/tasks', ['title' => 'Renew passport', 'due_date' => '2026-11-30', 'priority' => 'high'])->assertCreated();
    $this->postJson('/api/v1/tasks', ['title' => 'Call landlord', 'due_date' => '2026-12-02', 'due_time' => '10:00'])->assertCreated();
    $this->postJson('/api/v1/tasks', ['title' => 'Buy card', 'due_date' => '2026-12-03'])->assertCreated();
    $this->postJson('/api/v1/habits', ['name' => 'Stretch', 'completion_type' => 'check', 'schedule' => ['type' => 'weekdays', 'weekdays' => [3, 4]]])->assertCreated();
    newBlock();
    newEvent(['title' => 'Dentist', 'starts_at' => '2026-12-02T10:00:00Z', 'ends_at' => '2026-12-02T11:00:00Z', 'recurrence' => 'none']);

    $today = dayView('2026-12-02');
    expect($today['is_today'])->toBeTrue()
        ->and(collect($today['overdue'])->pluck('title')->all())->toBe(['Renew passport'])
        ->and(collect($today['tasks'])->pluck('title')->all())->toBe(['Call landlord'])
        ->and($today['habits'])->toBe(['due_count' => 1, 'items' => [['id' => $today['habits']['items'][0]['id'], 'name' => 'Stretch', 'status' => 'pending']]])
        ->and(collect($today['blocks'])->pluck('name')->all())->toBe(['Deep work'])
        ->and(collect($today['events'])->pluck('title')->all())->toBe(['Dentist']);

    $tomorrow = dayView('2026-12-03');
    expect($tomorrow['overdue'])->toBe([])                               // AC2
        ->and(collect($tomorrow['tasks'])->pluck('title')->all())->toBe(['Buy card'])
        ->and($tomorrow['habits']['items'][0]['status'])->toBe('upcoming')
        ->and($tomorrow['events'])->toBe([]);

    $saturday = dayView('2026-12-05');                                    // AC3: nothing planned
    expect([$saturday['tasks'], $saturday['blocks'], $saturday['events'], $saturday['habits']['items']])->toBe([[], [], [], []]);
});

it('lists tasks, blocks and events for a calendar range', function () {
    member(['time_zone' => 'UTC']);
    $this->postJson('/api/v1/tasks', ['title' => 'In range', 'due_date' => '2026-12-10'])->assertCreated();
    $this->postJson('/api/v1/tasks', ['title' => 'Out of range', 'due_date' => '2027-02-10'])->assertCreated();
    newBlock();
    newEvent();
    $cal = $this->getJson('/api/v1/calendar?from=2026-11-30&to=2027-01-10')->assertOk()->json('data');
    expect(collect($cal['tasks'])->pluck('title')->all())->toBe(['In range'])
        ->and($cal['blocks'][0]['weekdays'])->toBe([1, 2, 3, 4, 5])
        ->and(count($cal['events']))->toBe(5);
});

it('never lets one member see or change another member blocks or events (NFR-SEC-004)', function () {
    member(['time_zone' => 'UTC']);
    $block = newBlock();
    $event = newEvent();
    member(['time_zone' => 'UTC']);
    foreach ([
        ['patchJson', "/api/v1/routine-blocks/{$block['id']}", ['name' => 'Mine', 'start_time' => '09:00', 'end_time' => '10:00', 'weekdays' => [1], 'version' => 1]],
        ['postJson', "/api/v1/routine-blocks/{$block['id']}/archive"],
        ['putJson', "/api/v1/routine-blocks/{$block['id']}/reminder", ['enabled' => true]],
        ['deleteJson', "/api/v1/routine-blocks/{$block['id']}"],
        ['getJson', "/api/v1/events/{$event['id']}"],
        ['patchJson', "/api/v1/events/{$event['id']}", ['title' => 'Mine', 'starts_at' => '2026-12-07T09:00:00Z', 'ends_at' => '2026-12-07T10:00:00Z', 'version' => 1]],
        ['deleteJson', "/api/v1/events/{$event['id']}"],
    ] as $case) {
        [$method, $url, $body] = $case + [2 => []];
        expectError($this->{$method}($url, $body), 404, 'not_found');
    }
    $cal = $this->getJson('/api/v1/calendar?from=2026-11-30&to=2027-01-10')->json('data');
    expect([$cal['tasks'], $cal['blocks'], $cal['events']])->toBe([[], [], []])
        ->and($this->getJson('/api/v1/routine-blocks')->json('data'))->toBe([]);
});

it('puts open tasks due today, an overdue count and today blocks on Today (FR-CORE-012)', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-02T01:00:00Z'); // Wed 09:00 Manila
    $this->postJson('/api/v1/tasks', ['title' => 'Old', 'due_date' => '2026-11-30'])->assertCreated();
    $this->postJson('/api/v1/tasks', ['title' => 'Later', 'due_date' => '2026-12-02'])->assertCreated();
    $this->postJson('/api/v1/tasks', ['title' => 'Call', 'due_date' => '2026-12-02', 'due_time' => '10:00'])->assertCreated();
    $done = $this->postJson('/api/v1/tasks', ['title' => 'Done one', 'due_date' => '2026-12-02'])->json('data');
    $this->postJson("/api/v1/tasks/{$done['id']}/complete")->assertOk();
    newBlock(['name' => 'Sleep', 'start_time' => '23:00', 'end_time' => '07:00', 'weekdays' => [2]]);
    $plan = $this->getJson('/api/v1/dashboard/today')->assertOk()->json('data.plan');
    expect(collect($plan['tasks'])->pluck('title')->all())->toBe(['Call', 'Later'])
        ->and($plan['tasks_due_count'])->toBe(2)
        ->and($plan['overdue_count'])->toBe(1)
        ->and($plan['blocks'][0])->toMatchArray(['name' => 'Sleep', 'continues_from_previous_day' => true]);
});

it('archives a block off the planner with its reminder paused, and restores both (FR-PLAN-003)', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-02T00:00:00Z');
    $block = newBlock();
    $this->putJson("/api/v1/routine-blocks/{$block['id']}/reminder", ['enabled' => true])->assertOk();
    $this->postJson("/api/v1/routine-blocks/{$block['id']}/archive")->assertOk()->assertJsonPath('data.archived_at', '2026-12-02T00:00:00Z');
    expect($this->getJson('/api/v1/routine-blocks')->json('data'))->toBe([])
        ->and($this->getJson('/api/v1/routine-blocks?archived=1')->json('data.0.id'))->toBe($block['id'])
        ->and(dayView('2026-12-02')['blocks'])->toBe([])
        ->and(DB::table('reminder_rules')->value('is_enabled'))->toBeFalse();
    $this->postJson("/api/v1/routine-blocks/{$block['id']}/restore")->assertOk()->assertJsonPath('data.archived_at', null)->assertJsonPath('data.reminder', true);
    expect($this->getJson('/api/v1/routine-blocks?archived=1')->json('data'))->toBe([])
        ->and(dayView('2026-12-02')['blocks'][0]['name'])->toBe('Deep work')
        ->and(DB::table('reminder_rules')->value('is_enabled'))->toBeTrue()
        ->and(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-02 09:00:00');
});

it('shows events in the range even when a member has over 1,000 past one-off events (Phase 13)', function () {
    $owner = member()->id;
    $rows = [];
    for ($i = 0; $i < 1100; $i++) {
        $start = CarbonImmutable::parse('2024-01-01T09:00:00Z')->addHours($i * 12);
        $rows[] = ['id' => (string) Str::uuid7(), 'owner_id' => $owner, 'title' => "Past {$i}", 'starts_at' => $start, 'ends_at' => $start->addHour(), 'time_zone' => 'UTC'];
    }
    foreach (array_chunk($rows, 500) as $chunk) {
        DB::table('events')->insert($chunk);
    }
    newEvent(['title' => 'Dentist', 'recurrence' => 'none', 'starts_at' => '2026-12-09T09:00:00Z', 'ends_at' => '2026-12-09T10:00:00Z']);

    $titles = collect($this->getJson('/api/v1/calendar?from=2026-12-07&to=2026-12-13')->assertOk()->json('data.events'))->pluck('title')->all();
    expect($titles)->toBe(['Dentist']);
});

it('keeps a long one-off event that started before the range and ends inside it', function () {
    member();
    newEvent(['title' => 'Retreat', 'recurrence' => 'none', 'is_all_day' => true, 'starts_at' => null, 'ends_at' => null, 'start_date' => '2026-11-20', 'end_date' => '2026-12-08']);
    newEvent(['title' => 'Old', 'recurrence' => 'none', 'is_all_day' => true, 'starts_at' => null, 'ends_at' => null, 'start_date' => '2026-11-20', 'end_date' => '2026-11-22']);

    $titles = collect($this->getJson('/api/v1/calendar?from=2026-12-07&to=2026-12-13')->assertOk()->json('data.events'))->pluck('title')->unique()->values()->all();
    expect($titles)->toBe(['Retreat']);
});
