<?php

use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\DispatchDueReminders;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Phase 07 — routine reminders, in-app only. FR-NOT-002, FR-NOT-003, FR-NOT-006, FR-NOT-007, EC-01. */
afterEach(fn () => CarbonImmutable::setTestNow());

function routineWithReminder(string $time = '21:00'): array
{
    $routine = test()->postJson('/api/v1/care-routines', [
        'name' => 'Evening skincare', 'time_of_day' => 'evening', 'weekdays' => [1, 2, 3, 4, 5, 6, 7], 'steps' => ['Cleanse', 'Moisturise'],
    ])->json('data');
    test()->putJson("/api/v1/care-routines/{$routine['id']}/reminders", ['times' => [$time]])->assertOk()->assertJsonPath('data.reminder_times', [$time]);

    return $routine;
}

function dispatchAt(string $utc): int
{
    CarbonImmutable::setTestNow($utc);

    return app(DispatchDueReminders::class)(CarbonImmutable::parse($utc));
}

function deliveries(): array
{
    return DB::table('reminder_deliveries')->orderBy('created_at')->get(['status', 'skip_reason', 'deliver_after'])->map(fn ($r) => (array) $r)->all();
}

it('delivers a generic in-app reminder at the member local time, once', function () {
    $user = member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    $routine = routineWithReminder('21:00');
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-01 13:00:00');

    expect(dispatchAt('2026-12-01T12:59:00Z'))->toBe(0);
    expect(dispatchAt('2026-12-01T13:00:30Z'))->toBe(1);
    expect(dispatchAt('2026-12-01T13:01:00Z'))->toBe(0); // no duplicate
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-02 13:00:00');

    $notification = DB::table('notifications')->where('owner_id', $user->id)->sole();
    expect($notification->category)->toBe('routine_reminder')
        ->and($notification->message_key)->toBe('routine_reminder.due')
        ->and(json_decode($notification->data, true))->toBe(['link' => '/self-care']);
    // FR-NOT-006: nothing the member wrote reaches the notification.
    expect(json_encode($notification))->not->toContain('Evening skincare')->not->toContain('Cleanse');
    $this->getJson('/api/v1/notifications')->assertJsonPath('data.0.message_key', 'routine_reminder.due');
});

it('skips the reminder when every step is already checked that day', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    $routine = routineWithReminder();
    foreach ($routine['steps'] as $step) {
        $this->putJson("/api/v1/care-routine-steps/{$step['id']}/checks/2026-12-01")->assertOk();
    }
    dispatchAt('2026-12-01T13:00:00Z');
    expect(deliveries()[0])->toMatchArray(['status' => 'skipped', 'skip_reason' => 'already_satisfied'])
        ->and(DB::table('notifications')->count())->toBe(0);
});

it('holds a reminder during quiet hours and delivers when they end', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    $this->putJson('/api/v1/me/quiet-hours', ['start' => '20:00', 'end' => '22:00', 'version' => 0])->assertOk();
    routineWithReminder('21:00');

    dispatchAt('2026-12-01T13:00:00Z');
    expect(deliveries()[0]['status'])->toBe('deferred')
        ->and(deliveries()[0]['deliver_after'])->toStartWith('2026-12-01 14:00:00')
        ->and(DB::table('notifications')->count())->toBe(0);

    expect(dispatchAt('2026-12-01T13:30:00Z'))->toBe(0);
    expect(dispatchAt('2026-12-01T14:00:00Z'))->toBe(1);
    expect(deliveries()[0]['status'])->toBe('delivered')->and(DB::table('notifications')->count())->toBe(1);
});

it('skips when the category is off or self-care is hidden', function (callable $setUp, string $reason) {
    $user = member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    routineWithReminder('21:00');
    $setUp($this, $user);
    dispatchAt('2026-12-01T21:00:00Z');
    expect(deliveries()[0])->toMatchArray(['status' => 'skipped', 'skip_reason' => $reason])
        ->and(DB::table('notifications')->count())->toBe(0);
})->with([
    'category off' => [fn ($t) => $t->putJson('/api/v1/me/notification-preferences', ['preferences' => [['category' => 'routine_reminder', 'channel' => 'in_app', 'enabled' => false]]])->assertOk(), 'category_disabled'],
    'module hidden' => [fn ($t) => $t->putJson('/api/v1/me/modules', ['visible_modules' => ['habits', 'journal', 'money']])->assertOk(), 'module_hidden'],
]);

it('stops reminding for archived or deleted routines and follows day changes', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z'); // Tuesday
    $routine = routineWithReminder('21:00');

    $this->patchJson("/api/v1/care-routines/{$routine['id']}", ['name' => 'Evening skincare', 'time_of_day' => 'evening', 'weekdays' => [5], 'version' => 1])->assertOk();
    expect(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-04 21:00:00'); // Friday

    $this->postJson("/api/v1/care-routines/{$routine['id']}/archive")->assertNoContent();
    expect((array) DB::table('reminder_rules')->first(['is_enabled', 'next_fire_at']))->toBe(['is_enabled' => false, 'next_fire_at' => null]);
    expect(dispatchAt('2026-12-04T21:00:00Z'))->toBe(0);

    $this->deleteJson("/api/v1/care-routines/{$routine['id']}")->assertNoContent();
    expect(DB::table('reminder_rules')->count())->toBe(0);
});

it('moves reminders to the new zone when the member changes time zone (EC-01)', function () {
    $user = member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    routineWithReminder('21:00');
    $this->patchJson('/api/v1/me', ['time_zone' => 'Europe/London', 'version' => $user->fresh()->version])->assertOk();
    expect((array) DB::table('reminder_rules')->first(['time_zone', 'next_fire_at']))
        ->toMatchArray(['time_zone' => 'Europe/London'])
        ->and(DB::table('reminder_rules')->value('next_fire_at'))->toStartWith('2026-12-01 21:00:00');
});

it('validates reminder times and turns reminders off with an empty list', function () {
    member();
    $routine = routineWithReminder('07:30');
    expectError($this->putJson("/api/v1/care-routines/{$routine['id']}/reminders", ['times' => ['25:00']]), 422, 'validation_failed');
    expectError($this->putJson("/api/v1/care-routines/{$routine['id']}/reminders", ['times' => ['07:00', '07:00']]), 422, 'validation_failed');
    expectError($this->putJson("/api/v1/care-routines/{$routine['id']}/reminders", ['times' => ['06:00', '07:00', '08:00', '09:00', '10:00', '11:00']]), 422, 'validation_failed');
    $this->putJson("/api/v1/care-routines/{$routine['id']}/reminders", ['times' => ['21:00', '07:30']])->assertJsonPath('data.reminder_times', ['07:30', '21:00']);
    $this->putJson("/api/v1/care-routines/{$routine['id']}/reminders", ['times' => []])->assertJsonPath('data.reminder_times', []);
    expect(DB::table('reminder_rules')->count())->toBe(0);
});

it('keeps reminders private: no access to another member routine, and only the owner is notified', function () {
    $owner = User::factory()->create(['time_zone' => 'UTC']);
    $this->actingAs($owner);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    $routine = routineWithReminder('21:00');

    $other = member(['time_zone' => 'UTC']);
    expectError($this->putJson("/api/v1/care-routines/{$routine['id']}/reminders", ['times' => ['08:00']]), 404, 'not_found');
    dispatchAt('2026-12-01T21:00:00Z');
    expect(DB::table('notifications')->where('owner_id', $owner->id)->count())->toBe(1)
        ->and(DB::table('notifications')->where('owner_id', $other->id)->count())->toBe(0);
    $this->getJson('/api/v1/notifications')->assertJsonCount(0, 'data');
});
