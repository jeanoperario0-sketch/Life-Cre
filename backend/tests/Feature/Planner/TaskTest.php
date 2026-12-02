<?php

use App\Domain\Notifications\Jobs\DeliverReminder;
use App\Domain\Notifications\Reminders\DispatchDueReminders;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;

/** Phase 08 — tasks. FR-PLAN-001, 005, FR-NOT-002 (ADR-0018), US-070. 2026-12-02 is a Wednesday. */
afterEach(fn () => CarbonImmutable::setTestNow());

function newTask(array $overrides = []): array
{
    return test()->postJson('/api/v1/tasks', ['title' => 'Renew passport', ...$overrides])->assertCreated()->json('data');
}

it('creates a task with due date, priority and notes (US-070 AC1)', function () {
    member();
    $task = newTask(['due_date' => '2027-03-15', 'priority' => 'high', 'notes' => 'Bring photos']);
    expect($task)->toMatchArray([
        'title' => 'Renew passport', 'notes' => 'Bring photos', 'due_date' => '2027-03-15', 'due_time' => null,
        'priority' => 'high', 'status' => 'open', 'completed_at' => null, 'recurrence' => null, 'reminder' => false, 'version' => 1,
    ]);
    expect(newTask(['title' => 'Call landlord'])['priority'])->toBe('medium');
});

it('validates titles and date, time and repeat combinations (US-070 AC3)', function () {
    member();
    expectError($this->postJson('/api/v1/tasks', ['title' => '']), 422, 'validation_failed')->assertJsonPath('error.fields.title.0', 'Give the task a title.');
    expectError($this->postJson('/api/v1/tasks', ['title' => str_repeat('a', 201)]), 422, 'validation_failed')->assertJsonPath('error.fields.title.0', 'Keep the title to 200 characters or fewer.');
    expectError($this->postJson('/api/v1/tasks', ['title' => 'A', 'due_time' => '09:00']), 422, 'validation_failed')->assertJsonPath('error.fields.due_time.0', 'Set a due date before a time.');
    expectError($this->postJson('/api/v1/tasks', ['title' => 'A', 'recurrence' => 'weekly']), 422, 'validation_failed')->assertJsonPath('error.fields.recurrence.0', 'Set a due date for a repeating task.');
    expectError($this->postJson('/api/v1/tasks', ['title' => 'A', 'due_date' => '2026-12-05', 'reminder' => true]), 422, 'validation_failed')->assertJsonPath('error.fields.reminder.0', 'Set a due date and time to get a reminder.');
    expectError($this->postJson('/api/v1/tasks', ['title' => 'A', 'priority' => 'urgent']), 422, 'validation_failed');
});

it('completes and reopens a task, idempotently (US-070 AC2)', function () {
    member();
    $task = newTask(['due_date' => '2026-12-05']);
    $done = $this->postJson("/api/v1/tasks/{$task['id']}/complete")->assertOk()->assertJsonPath('meta.next_task', null)->json('data');
    expect($done['status'])->toBe('done')->and($done['completed_at'])->not->toBeNull();
    $again = $this->postJson("/api/v1/tasks/{$task['id']}/complete")->assertOk()->json('data');
    expect($again['completed_at'])->toBe($done['completed_at'])->and($again['version'])->toBe($done['version']);
    $this->postJson("/api/v1/tasks/{$task['id']}/reopen")->assertOk()->assertJsonPath('data.status', 'open')->assertJsonPath('data.completed_at', null);
});

it('hands a weekly repeat to a new open task and keeps the done one as history (US-070 AC4)', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-02T09:00:00Z');
    $task = newTask(['title' => 'Water plants', 'due_date' => '2026-11-30', 'due_time' => '18:00', 'recurrence' => 'weekly', 'reminder' => true]);
    $res = $this->postJson("/api/v1/tasks/{$task['id']}/complete")->assertOk();
    expect($res->json('data'))->toMatchArray(['status' => 'done', 'recurrence' => null])
        ->and($res->json('meta.next_task'))->toMatchArray(['title' => 'Water plants', 'due_date' => '2026-12-07', 'due_time' => '18:00', 'recurrence' => 'weekly', 'status' => 'open', 'reminder' => true]);
    // Completing the finished one again, or reopening and completing it, makes no second copy.
    $this->postJson("/api/v1/tasks/{$task['id']}/complete")->assertOk();
    $this->postJson("/api/v1/tasks/{$task['id']}/reopen")->assertOk();
    $this->postJson("/api/v1/tasks/{$task['id']}/complete")->assertOk()->assertJsonPath('meta.next_task', null);
    expect(DB::table('tasks')->where('status', 'open')->count())->toBe(1)
        ->and(DB::table('tasks')->count())->toBe(2);
});

it('lists upcoming, undated and done tasks with cursor pages', function () {
    member();
    newTask(['title' => 'Later', 'due_date' => '2026-12-20']);
    newTask(['title' => 'Soon', 'due_date' => '2026-12-03']);
    newTask(['title' => 'Someday']);
    $finished = newTask(['title' => 'Finished', 'due_date' => '2026-12-01']);
    $this->postJson("/api/v1/tasks/{$finished['id']}/complete")->assertOk();

    expect(collect($this->getJson('/api/v1/tasks')->json('data'))->pluck('title')->all())->toBe(['Soon', 'Later'])
        ->and(collect($this->getJson('/api/v1/tasks?from=2026-12-10&to=2026-12-31')->json('data'))->pluck('title')->all())->toBe(['Later'])
        ->and(collect($this->getJson('/api/v1/tasks?view=undated')->json('data'))->pluck('title')->all())->toBe(['Someday'])
        ->and(collect($this->getJson('/api/v1/tasks?view=done')->json('data'))->pluck('title')->all())->toBe(['Finished']);
    $page = $this->getJson('/api/v1/tasks?per_page=1')->assertOk();
    expect($page->json('data.0.title'))->toBe('Soon')->and($page->json('meta.next_cursor'))->toBeString();
    expect($this->getJson('/api/v1/tasks?per_page=1&cursor='.$page->json('meta.next_cursor'))->json('data.0.title'))->toBe('Later');
});

it('edits with version checks and keeps the reminder in step with the due time', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-02T00:00:00Z');
    $task = newTask(['due_date' => '2026-12-03', 'due_time' => '09:00', 'reminder' => true]);
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-03 01:00:00');
    $edited = $this->patchJson("/api/v1/tasks/{$task['id']}", ['title' => 'Renew passport', 'due_date' => '2026-12-04', 'due_time' => '10:30', 'reminder' => true, 'version' => 1])->assertOk()->json('data');
    expect($edited['version'])->toBe(2)->and(DB::table('reminder_rules')->count())->toBe(1)
        ->and(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-04 02:30:00');
    expectError($this->patchJson("/api/v1/tasks/{$task['id']}", ['title' => 'Old', 'version' => 1]), 409, 'version_conflict')
        ->assertJsonPath('error.current.due_date', '2026-12-04');
    $this->patchJson("/api/v1/tasks/{$task['id']}", ['title' => 'Renew passport', 'due_date' => '2026-12-04', 'version' => 2])->assertOk()->assertJsonPath('data.reminder', false);
    expect(DB::table('reminder_rules')->count())->toBe(0);
});

it('sends a one-time generic reminder at the due time, once, and never for a finished task (ADR-0018)', function () {
    $user = member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-02T00:00:00Z');
    $task = newTask(['title' => 'Private task title', 'due_date' => '2026-12-02', 'due_time' => '14:00', 'reminder' => true]);
    $other = newTask(['title' => 'Other', 'due_date' => '2026-12-02', 'due_time' => '15:00', 'reminder' => true]);
    $this->postJson("/api/v1/tasks/{$other['id']}/complete")->assertOk();

    CarbonImmutable::setTestNow('2026-12-02T06:00:30Z'); // 14:00:30 in Manila
    expect(app(DispatchDueReminders::class)(CarbonImmutable::now()))->toBe(1);
    $note = DB::table('notifications')->where('owner_id', $user->id)->sole();
    expect($note->category)->toBe('task_reminder')->and($note->message_key)->toBe('task_reminder.due')
        ->and(json_encode($note))->not->toContain('Private task title');
    $rule = DB::table('reminder_rules')->where('source_id', $task['id'])->first();
    expect($rule->next_fire_at)->toBeNull();
    // The next days pass with no repeat; the finished task's reminder never fires.
    CarbonImmutable::setTestNow('2026-12-09T08:00:00Z');
    expect(app(DispatchDueReminders::class)(CarbonImmutable::now()))->toBe(0);
    expect(DB::table('notifications')->count())->toBe(1);
});

it('does not schedule a reminder for a due time already past, and reopening restores a future one', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-02T12:00:00Z');
    $past = newTask(['due_date' => '2026-12-02', 'due_time' => '09:00', 'reminder' => true]);
    expect(DB::table('reminder_rules')->where('source_id', $past['id'])->value('is_enabled'))->toBeFalse();
    $future = newTask(['due_date' => '2026-12-03', 'due_time' => '09:00', 'reminder' => true]);
    $this->postJson("/api/v1/tasks/{$future['id']}/complete")->assertOk();
    expect(DB::table('reminder_rules')->where('source_id', $future['id'])->value('is_enabled'))->toBeFalse();
    $this->postJson("/api/v1/tasks/{$future['id']}/reopen")->assertOk()->assertJsonPath('data.reminder', true);
    expect(DB::table('reminder_rules')->where('source_id', $future['id'])->value('next_fire_at'))->toStartWith('2026-12-03 09:00:00');
});

it('fires a one-time reminder inside a DST gap at the jump (EC-02)', function () {
    member(['time_zone' => 'America/New_York']);
    CarbonImmutable::setTestNow('2027-03-13T15:00:00Z');
    newTask(['due_date' => '2027-03-14', 'due_time' => '02:30', 'reminder' => true]);
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2027-03-14 07:00:00');
});

it('deletes a task with its reminder', function () {
    member();
    CarbonImmutable::setTestNow('2026-12-02T00:00:00Z');
    $task = newTask(['due_date' => '2026-12-10', 'due_time' => '09:00', 'reminder' => true]);
    $this->deleteJson("/api/v1/tasks/{$task['id']}")->assertNoContent();
    expect(DB::table('reminder_rules')->count())->toBe(0);
    expectError($this->getJson("/api/v1/tasks/{$task['id']}"), 404, 'not_found');
});

it('never lets one member read or change another member task (NFR-SEC-004)', function () {
    member();
    $task = newTask();
    member();
    foreach ([
        ['getJson', "/api/v1/tasks/{$task['id']}"],
        ['patchJson', "/api/v1/tasks/{$task['id']}", ['title' => 'Mine', 'version' => 1]],
        ['postJson', "/api/v1/tasks/{$task['id']}/complete"],
        ['postJson', "/api/v1/tasks/{$task['id']}/reopen"],
        ['deleteJson', "/api/v1/tasks/{$task['id']}"],
    ] as $case) {
        [$method, $url, $body] = $case + [2 => []];
        expectError($this->{$method}($url, $body), 404, 'not_found');
    }
    expect($this->getJson('/api/v1/tasks?view=undated')->json('data'))->toBe([]);
});

it('queues one delivery job per due reminder; a task finished before the job runs is skipped, and a retry sends nothing twice', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-02T00:00:00Z');
    $task = newTask(['title' => 'Call', 'due_date' => '2026-12-02', 'due_time' => '14:00', 'reminder' => true]);
    $later = newTask(['title' => 'Write', 'due_date' => '2026-12-02', 'due_time' => '14:00', 'reminder' => true]);

    Queue::fake();
    CarbonImmutable::setTestNow('2026-12-02T06:00:10Z');
    expect(app(DispatchDueReminders::class)(CarbonImmutable::now()))->toBe(2);
    Queue::assertPushed(DeliverReminder::class, 2);
    // Running the dispatcher again in the same minute claims nothing new.
    expect(app(DispatchDueReminders::class)(CarbonImmutable::now()))->toBe(0);

    // The member finishes one task between the dispatch and the job.
    $this->postJson("/api/v1/tasks/{$task['id']}/complete")->assertOk();
    $jobs = Queue::pushed(DeliverReminder::class);
    foreach ($jobs as $job) {
        app()->call([$job, 'handle']);
        app()->call([$job, 'handle']); // a retry of the same job
    }
    $byTask = DB::table('reminder_deliveries')->join('reminder_rules', 'reminder_rules.id', '=', 'reminder_deliveries.rule_id')
        ->pluck('reminder_deliveries.status', 'reminder_rules.source_id');
    expect($byTask[$task['id']])->toBe('skipped')
        ->and($byTask[$later['id']])->toBe('delivered')
        ->and(DB::table('notifications')->count())->toBe(1);
});
