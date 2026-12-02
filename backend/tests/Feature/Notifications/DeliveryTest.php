<?php

use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Identity\Notifications\ResetPasswordLink;
use App\Domain\Identity\Notifications\VerifyEmailAddress;
use App\Domain\Notifications\Jobs\DeliverReminder;
use App\Domain\Notifications\Reminders\DispatchDueReminders;
use App\Domain\Notifications\Reminders\ReminderSource;
use App\Domain\Notifications\Reminders\ReminderSources;
use App\Domain\Notifications\Summaries\DispatchWeeklySummaries;
use App\Domain\Notifications\Summaries\SendWeeklySummary;
use App\Domain\Shared\Ownership\OwnerContext;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;

/**
 * Phase 11 — delivery rules: preferences and defaults, quiet hours, time zones, retries and duplicate prevention
 * for reminders, weekly summaries and security emails. FR-NOT-001..008, US-110..113, EC-02, EC-14.
 */
afterEach(fn () => CarbonImmutable::setTestNow());

function habitReminderAt(string $time): string
{
    $id = test()->postJson('/api/v1/habits', ['name' => 'Stretch before bed', 'completion_type' => 'check', 'schedule' => ['type' => 'daily']])->json('data.id');
    test()->putJson("/api/v1/habits/{$id}/reminders", ['times' => [$time]])->assertOk();

    return $id;
}

function dispatchRemindersAt(string $utc): int
{
    CarbonImmutable::setTestNow($utc);

    return app(DispatchDueReminders::class)(CarbonImmutable::parse($utc));
}

function dispatchSummariesAt(string $utc): int
{
    CarbonImmutable::setTestNow($utc);

    return app(DispatchWeeklySummaries::class)(CarbonImmutable::parse($utc));
}

function setPreference(string $category, string $channel, bool $enabled): void
{
    test()->putJson('/api/v1/me/notification-preferences', ['preferences' => [['category' => $category, 'channel' => $channel, 'enabled' => $enabled]]])->assertOk();
}

function preference(string $category, string $channel): array
{
    return collect(test()->getJson('/api/v1/me/notification-preferences')->json('data'))
        ->first(fn ($p) => $p['category'] === $category && $p['channel'] === $channel);
}

// Preferences ----------------------------------------------------------------------------------------------------

it('keeps journal prompts and weekly summaries off until turned on, and locks security and export notices', function () {
    member();
    expect(preference('weekly_summary', 'in_app'))->toMatchArray(['enabled' => false, 'locked' => false])
        ->and(preference('journal_prompt', 'in_app'))->toMatchArray(['enabled' => false, 'locked' => false])
        ->and(preference('habit_reminder', 'in_app'))->toMatchArray(['enabled' => true, 'locked' => false])
        ->and(preference('habit_reminder', 'email'))->toMatchArray(['enabled' => false, 'locked' => false])
        ->and(preference('account_security', 'email'))->toMatchArray(['enabled' => true, 'locked' => true])
        ->and(preference('export_ready', 'in_app'))->toMatchArray(['enabled' => true, 'locked' => true])
        ->and(preference('account_security', 'in_app'))->toMatchArray(['enabled' => true, 'locked' => false]);

    $bad = $this->putJson('/api/v1/me/notification-preferences', ['preferences' => [['category' => 'export_ready', 'channel' => 'in_app', 'enabled' => false]]]);
    expect(json_encode(expectError($bad, 422, 'validation_failed')->json('error.fields')))->toContain("Export notices can't be turned off.");
    $bad = $this->putJson('/api/v1/me/notification-preferences', ['preferences' => [['category' => 'account_security', 'channel' => 'email', 'enabled' => false]]]);
    expect(json_encode(expectError($bad, 422, 'validation_failed')->json('error.fields')))->toContain("Security emails can't be turned off.");
    expectError($this->putJson('/api/v1/me/notification-preferences', ['preferences' => [['category' => 'habit_reminder', 'channel' => 'push', 'enabled' => true]]]), 422, 'validation_failed');

    setPreference('weekly_summary', 'in_app', true);
    expect(preference('weekly_summary', 'in_app')['enabled'])->toBeTrue();
});

it('skips a habit reminder when habit reminders are off, and when the habit is already done (US-111 AC2, US-112 AC1)', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    $habit = habitReminderAt('21:00');
    setPreference('habit_reminder', 'in_app', false);
    dispatchRemindersAt('2026-12-01T21:00:00Z');
    expect(DB::table('reminder_deliveries')->value('skip_reason'))->toBe('category_disabled');

    setPreference('habit_reminder', 'in_app', true);
    $this->putJson("/api/v1/habits/{$habit}/completions/2026-12-02")->assertOk();
    dispatchRemindersAt('2026-12-02T21:00:00Z');
    expect(DB::table('reminder_deliveries')->orderByDesc('scheduled_for')->value('skip_reason'))->toBe('already_satisfied')
        ->and(DB::table('notifications')->count())->toBe(0);

    dispatchRemindersAt('2026-12-03T21:00:00Z');
    $n = DB::table('notifications')->sole();
    expect($n->message_key)->toBe('habit_reminder.generic')->and(json_encode($n))->not->toContain('Stretch');
});

it('fires a 21:00 New York habit reminder at 21:00 local on both sides of the November DST change (US-111 AC1, EC-02)', function () {
    member(['time_zone' => 'America/New_York']);
    CarbonImmutable::setTestNow('2026-10-31T12:00:00Z');
    habitReminderAt('21:00');
    expect(dispatchRemindersAt('2026-11-01T00:59:00Z'))->toBe(0);
    expect(dispatchRemindersAt('2026-11-01T01:00:00Z'))->toBe(1);   // 21:00 EDT, Saturday 31 October
    expect(dispatchRemindersAt('2026-11-02T01:00:00Z'))->toBe(0);   // 20:00 EST: not yet
    expect(dispatchRemindersAt('2026-11-02T02:00:00Z'))->toBe(1);   // 21:00 EST, Sunday 1 November
    expect(DB::table('notifications')->count())->toBe(2);
});

it('holds a reminder inside quiet hours that cross midnight and sends it once when they end (US-111 AC3, EC-14)', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    $this->putJson('/api/v1/me/quiet-hours', ['start' => '22:00', 'end' => '07:00', 'version' => 0])->assertOk();
    habitReminderAt('22:30');

    dispatchRemindersAt('2026-12-01T14:30:00Z');                       // 22:30 Manila
    expect(DB::table('reminder_deliveries')->value('status'))->toBe('deferred')
        ->and(DB::table('reminder_deliveries')->value('deliver_after'))->toStartWith('2026-12-01 23:00:00'); // 07:00 Manila
    dispatchRemindersAt('2026-12-01T22:59:00Z');
    expect(DB::table('notifications')->count())->toBe(0);
    dispatchRemindersAt('2026-12-01T23:00:00Z');
    dispatchRemindersAt('2026-12-01T23:01:00Z');
    expect(DB::table('notifications')->count())->toBe(1);
});

// Retries and duplicates -----------------------------------------------------------------------------------------

it('retries a reminder after a transient failure without sending it twice', function () {
    $user = member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    habitReminderAt('21:00');
    $delivery = null;
    Queue::fake();
    dispatchRemindersAt('2026-12-01T21:00:00Z');
    Queue::assertPushed(DeliverReminder::class, function (DeliverReminder $job) use (&$delivery) {
        $delivery = $job->deliveryId;

        return $job->queue === 'reminders';
    });
    $job = new DeliverReminder($delivery);
    expect($job->tries)->toBe(5)->and($job->backoff)->toBe([10, 30, 60, 120]);

    // Attempt 1 fails mid-way (after the checks, before the notification): the transaction rolls back,
    // nothing is sent, and the delivery stays pending for the next attempt.
    $failing = new ReminderSources([new class(app(ReminderSources::class)->get('habit')) implements ReminderSource
    {
        public function __construct(private readonly ReminderSource $real) {}

        public function sourceType(): string
        {
            return $this->real->sourceType();
        }

        public function category(): string
        {
            return $this->real->category();
        }

        public function module(): string
        {
            return $this->real->module();
        }

        public function messageKey(): string
        {
            return $this->real->messageKey();
        }

        public function link(string $sourceId): string
        {
            return $this->real->link($sourceId);
        }

        public function isActive(string $sourceId): bool
        {
            return $this->real->isActive($sourceId);
        }

        public function isSatisfied(string $sourceId, string $localDate, string $timeZone): bool
        {
            throw new RuntimeException('database went away');
        }
    }]);
    expect(fn () => $job->handle($failing, app(OwnerContext::class)))->toThrow(RuntimeException::class);
    expect(DB::table('reminder_deliveries')->value('status'))->toBe('pending')
        ->and(DB::table('notifications')->count())->toBe(0);

    // Attempt 2 delivers; a late duplicate run of the same job does nothing.
    $job->handle(app(ReminderSources::class), app(OwnerContext::class));
    $job->handle(app(ReminderSources::class), app(OwnerContext::class));
    expect(DB::table('reminder_deliveries')->value('status'))->toBe('delivered')
        ->and(DB::table('notifications')->where('owner_id', $user->id)->count())->toBe(1);

});

it('marks a reminder failed after its last attempt, and never sends it later', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    habitReminderAt('21:00');
    Queue::fake();
    dispatchRemindersAt('2026-12-01T21:00:00Z');
    $id = DB::table('reminder_deliveries')->value('id');
    (new DeliverReminder($id))->failed(new RuntimeException('mail down'));
    expect(DB::table('reminder_deliveries')->value('status'))->toBe('failed');

    (new DeliverReminder($id))->handle(app(ReminderSources::class), app(OwnerContext::class));
    expect(DB::table('notifications')->count())->toBe(0);
});

it('creates one delivery per occurrence even when two dispatchers read the same due rule', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z');
    habitReminderAt('21:00');
    expect(dispatchRemindersAt('2026-12-01T21:00:00Z'))->toBe(1);
    // A second server that read the rule before the first one moved it on: same occurrence again.
    DB::table('reminder_rules')->update(['next_fire_at' => '2026-12-01 21:00:00+00']);
    expect(dispatchRemindersAt('2026-12-01T21:00:05Z'))->toBe(0);
    expect(DB::table('reminder_deliveries')->count())->toBe(1)
        ->and(DB::table('notifications')->count())->toBe(1);
});

// Weekly summary (FR-NOT-008) ------------------------------------------------------------------------------------

it('sends no weekly summary unless the member turned it on', function () {
    member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    expect(dispatchSummariesAt('2026-11-30T01:00:00Z'))->toBe(0)
        ->and(DB::table('notifications')->count())->toBe(0);
});

it('sends one generic weekly summary from 08:00 local on the first day of the week', function () {
    $user = member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    setPreference('weekly_summary', 'in_app', true);

    expect(dispatchSummariesAt('2026-11-29T23:59:00Z'))->toBe(0);    // Monday 07:59 Manila
    expect(dispatchSummariesAt('2026-11-30T00:00:00Z'))->toBe(1);    // Monday 08:00
    expect(dispatchSummariesAt('2026-11-30T00:15:00Z'))->toBe(0);    // already sent
    (new SendWeeklySummary($user->id, '2026-11-23'))->handle(app(OwnerContext::class)); // a retried job
    (new SendWeeklySummary($user->id, '2026-11-23'))->handle(app(OwnerContext::class));

    $n = DB::table('notifications')->where('category', 'weekly_summary')->sole();
    expect($n->message_key)->toBe('weekly_summary.ready')
        ->and(json_decode($n->data, true))->toEqual(['week' => '2026-11-23', 'link' => '/insights?week=2026-11-23']);
    $this->getJson('/api/v1/notifications')->assertJsonPath('data.0.message_key', 'weekly_summary.ready');

    expect(dispatchSummariesAt('2026-12-01T23:59:00Z'))->toBe(0)     // Wednesday: outside the window
        ->and(dispatchSummariesAt('2026-12-07T00:00:00Z'))->toBe(1); // next Monday 08:00: the next week
});

it('waits for quiet hours to end before adding the weekly summary', function () {
    member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    setPreference('weekly_summary', 'in_app', true);
    $this->putJson('/api/v1/me/quiet-hours', ['start' => '21:00', 'end' => '09:00', 'version' => 0])->assertOk();

    dispatchSummariesAt('2026-11-30T00:00:00Z');                       // 08:00, quiet
    expect(DB::table('notifications')->count())->toBe(0);
    expect(dispatchSummariesAt('2026-11-30T01:00:00Z'))->toBe(1);     // 09:00, quiet hours over
    expect(DB::table('notifications')->count())->toBe(1);
});

it('follows each member time zone and first day of week', function () {
    $manila = member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    setPreference('weekly_summary', 'in_app', true);
    $newYork = member(['time_zone' => 'America/New_York', 'week_start' => 1]);
    setPreference('weekly_summary', 'in_app', true);
    $sunday = member(['time_zone' => 'America/New_York', 'week_start' => 7]);
    setPreference('weekly_summary', 'in_app', true);

    $sent = fn () => DB::table('notifications')->orderBy('created_at')->orderBy('id')->pluck('owner_id')->all();

    // 12:59 UTC Sunday 29 Nov = 07:59 Sunday in New York and 20:59 Sunday in Manila: nobody yet.
    expect(dispatchSummariesAt('2026-11-29T12:59:00Z'))->toBe(0);

    // 13:00 UTC Sunday 29 Nov = 08:00 Sunday in New York: only the Sunday-first member, for the week 22–28 Nov.
    dispatchSummariesAt('2026-11-29T13:00:00Z');
    expect($sent())->toBe([$sunday->id])
        ->and(DB::table('notifications')->where('owner_id', $sunday->id)->value('data'))->toContain('2026-11-22');

    // 00:00 UTC Monday 30 Nov = 08:00 Monday in Manila; still Sunday in New York.
    dispatchSummariesAt('2026-11-30T00:00:00Z');
    expect($sent())->toBe([$sunday->id, $manila->id]);

    // 13:00 UTC Monday 30 Nov = 08:00 Monday in New York.
    dispatchSummariesAt('2026-11-30T13:00:00Z');
    expect(DB::table('notifications')->where('owner_id', $newYork->id)->count())->toBe(1)
        ->and(DB::table('notifications')->count())->toBe(3);
});

it('does nothing if the member turns the summary off after it was queued, or is leaving', function () {
    $user = member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    setPreference('weekly_summary', 'in_app', true);
    setPreference('weekly_summary', 'in_app', false);
    CarbonImmutable::setTestNow('2026-11-30T00:00:00Z');
    (new SendWeeklySummary($user->id, '2026-11-23'))->handle(app(OwnerContext::class));
    expect(DB::table('notifications')->count())->toBe(0);

    setPreference('weekly_summary', 'in_app', true);
    DB::table('users')->where('id', $user->id)->update(['state' => 'pending_deletion']);
    expect(dispatchSummariesAt('2026-11-30T00:00:00Z'))->toBe(0);
    (new SendWeeklySummary($user->id, '2026-11-23'))->handle(app(OwnerContext::class));
    expect(DB::table('notifications')->count())->toBe(0);
});

it('refuses a second weekly summary for the same week at the database', function () {
    $user = member();
    $row = fn () => ['id' => (string) Str::uuid7(), 'owner_id' => $user->id, 'category' => 'weekly_summary',
        'message_key' => 'weekly_summary.ready', 'data' => json_encode(['week' => '2026-11-23', 'link' => '/insights']), 'created_at' => now()];
    DB::table('notifications')->insert($row());
    expect(fn () => DB::table('notifications')->insert($row()))->toThrow(UniqueConstraintViolationException::class);
});

// Security email (FR-NOT-004) ------------------------------------------------------------------------------------

it('queues security emails with retries after commit, and keeps token emails off the queue', function () {
    $notice = new AccountNotice('password_changed');
    expect($notice)->toBeInstanceOf(ShouldQueue::class)
        ->and($notice->queue)->toBe('mail')
        ->and($notice->afterCommit)->toBeTrue()
        ->and($notice->tries)->toBe(5)
        ->and($notice->backoff())->toBe([30, 120, 300, 900]);
    expect(new ResetPasswordLink('token'))->not->toBeInstanceOf(ShouldQueue::class)
        ->and(new VerifyEmailAddress)->not->toBeInstanceOf(ShouldQueue::class);
});

it('sends no security email for a change that rolls back, and exactly one for a change that commits', function () {
    $user = member();
    $sent = fn () => count(app('mailer')->getSymfonyTransport()->messages());

    try {
        DB::transaction(function () use ($user) {
            $user->notify(new AccountNotice('mfa_enabled'));
            throw new RuntimeException('rolled back');
        });
    } catch (RuntimeException) {
    }
    expect($sent())->toBe(0);

    DB::transaction(fn () => $user->notify(new AccountNotice('mfa_enabled')));
    expect($sent())->toBe(1);
    $message = app('mailer')->getSymfonyTransport()->messages()->first()->toString();
    expect($message)->toContain('Two-step sign-in is on');
});

// Privacy and retention ------------------------------------------------------------------------------------------

it('shows each member only their own notifications and deletes them after the retention period', function () {
    $a = member(['time_zone' => 'Asia/Manila', 'week_start' => 1]);
    setPreference('weekly_summary', 'in_app', true);
    dispatchSummariesAt('2026-11-30T00:00:00Z');

    member();
    $this->getJson('/api/v1/notifications')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/notifications/unread-count')->assertJsonPath('data.count', 0);
    $id = DB::table('notifications')->where('owner_id', $a->id)->value('id');
    $this->postJson("/api/v1/notifications/{$id}/read")->assertNotFound();

    CarbonImmutable::setTestNow('2027-03-01T00:00:00Z'); // 91 days later
    $this->artisan('lifeos:purge')->assertSuccessful();
    expect(DB::table('notifications')->count())->toBe(0);
});
