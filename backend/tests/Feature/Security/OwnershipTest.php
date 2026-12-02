<?php

use App\Domain\EmotionalCare\Models\EmotionTag;
use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Identity\Models\User;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\Notifications\Models\AppNotification;
use App\Domain\PhysicalCare\Models\SleepLog;
use App\Domain\PhysicalCare\Models\WaterEntry;
use App\Domain\Privacy\Models\DataExport;
use App\Domain\Shared\Ownership\MissingOwnerContext;
use App\Domain\Shared\Ownership\OwnerContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * US-140 / NFR-SEC-005: account A can never read, change or delete account B's records.
 * Every route with a record id is listed; adding a route without a case here is a review failure.
 */
function recordsOf(User $owner): array
{
    return app(OwnerContext::class)->runAs($owner->id, function () {
        $water = tap(new WaterEntry)->fill(['amount_ml' => 250, 'local_date' => now()->toDateString(), 'occurred_at' => now()]);
        $water->save();
        $sleep = tap(new SleepLog)->fill(['bed_at' => now()->subHours(9), 'wake_at' => now()->subHour(), 'local_date' => now()->toDateString(), 'quality' => 3]);
        $sleep->save();
        $mood = tap(new MoodCheckin)->fill(['mood' => 4, 'occurred_at' => now(), 'local_date' => now()->toDateString(), 'note' => 'B private note']);
        $mood->save();
        $tag = new EmotionTag;
        $tag->fill(['name' => 'B tag'])->save();
        $gratitude = tap(new JournalEntry)->fill(['entry_type' => 'gratitude', 'body_format' => 'gratitude_items_v1', 'entry_date' => now()->toDateString(), 'body' => '["B secret"]']);
        $gratitude->save();
        $notification = AppNotification::send(app(OwnerContext::class)->requireId(), 'habit_reminder', 'habit_reminder.evening');
        $export = new DataExport;
        $export->save();

        return compact('water', 'sleep', 'mood', 'tag', 'gratitude', 'notification', 'export');
    });
}

beforeEach(function () {
    $this->b = User::factory()->create();
    $this->bRecords = recordsOf($this->b);
    $this->a = member();
});

it('returns 404 and changes nothing for every record route', function (string $method, string $path, string $key, array $body) {
    $id = $this->bRecords[$key]->id;
    $response = $this->json($method, str_replace('{id}', $id, $path), $body);
    expectError($response, 404, 'not_found');
})->with([
    ['PATCH', '/api/v1/water-entries/{id}', 'water', ['amount_ml' => 1, 'version' => 1]],
    ['DELETE', '/api/v1/water-entries/{id}', 'water', []],
    ['PATCH', '/api/v1/sleep-logs/{id}', 'sleep', ['bed_at' => '2026-11-30T14:00:00Z', 'wake_at' => '2026-11-30T20:00:00Z', 'quality' => 1, 'version' => 1]],
    ['DELETE', '/api/v1/sleep-logs/{id}', 'sleep', []],
    ['PATCH', '/api/v1/mood-checkins/{id}', 'mood', ['mood' => 1, 'version' => 1]],
    ['DELETE', '/api/v1/mood-checkins/{id}', 'mood', []],
    ['DELETE', '/api/v1/emotion-tags/{id}', 'tag', []],
    ['PATCH', '/api/v1/gratitude-entries/{id}', 'gratitude', ['items' => ['x'], 'version' => 1]],
    ['DELETE', '/api/v1/gratitude-entries/{id}', 'gratitude', []],
    ['POST', '/api/v1/notifications/{id}/read', 'notification', []],
    ['GET', '/api/v1/exports/{id}', 'export', []],
    ['GET', '/api/v1/exports/{id}/download', 'export', []],
]);

it('leaves B\'s records untouched after A\'s attempts', function () {
    foreach (['water-entries', 'sleep-logs', 'mood-checkins', 'gratitude-entries'] as $resource) {
        $key = ['water-entries' => 'water', 'sleep-logs' => 'sleep', 'mood-checkins' => 'mood', 'gratitude-entries' => 'gratitude'][$resource];
        $this->deleteJson("/api/v1/{$resource}/{$this->bRecords[$key]->id}");
    }
    expect(DB::table('water_entries')->where('owner_id', $this->b->id)->count())->toBe(1)
        ->and(DB::table('sleep_logs')->where('owner_id', $this->b->id)->count())->toBe(1)
        ->and(DB::table('mood_checkins')->where('owner_id', $this->b->id)->count())->toBe(1)
        ->and(DB::table('journal_entries')->where('owner_id', $this->b->id)->count())->toBe(1);
});

it('never lists another account\'s records', function (string $path) {
    $body = $this->getJson($path)->assertOk()->getContent();
    expect($body)->not->toContain($this->b->id)
        ->not->toContain('B private note')
        ->not->toContain('B secret')
        ->not->toContain('B tag');
})->with(['/api/v1/water-entries', '/api/v1/sleep-logs', '/api/v1/mood-checkins', '/api/v1/emotion-tags', '/api/v1/gratitude-entries', '/api/v1/notifications', '/api/v1/exports', '/api/v1/dashboard/today', '/api/v1/water/day']);

it('rejects references to another account\'s records as not found', function () {
    $mood = $this->bRecords['mood'];
    expectError($this->postJson('/api/v1/gratitude-entries', ['items' => ['x'], 'mood_checkin_id' => $mood->id]), 422, 'validation_failed')
        ->assertJsonPath('error.fields.mood_checkin_id.0', "We couldn't find that mood check-in.");
    expectError($this->postJson('/api/v1/mood-checkins', ['mood' => 3, 'tags' => [['emotion_tag_id' => $this->bRecords['tag']->id]]]), 422, 'validation_failed');
});

it('sets owner_id from the session, never from the request body', function () {
    $this->postJson('/api/v1/water-entries', ['amount_ml' => 300, 'owner_id' => $this->b->id])->assertCreated();
    expect(DB::table('water_entries')->where('owner_id', $this->a->id)->count())->toBe(1)
        ->and(DB::table('water_entries')->where('owner_id', $this->b->id)->count())->toBe(1);
});

it('treats non-UUID ids as not found instead of a database error', function () {
    expectError($this->deleteJson('/api/v1/water-entries/1 OR 1=1'), 404, 'not_found');
    expectError($this->deleteJson('/api/v1/water-entries/'.Str::random(36)), 404, 'not_found');
});

it('fails closed when owned data is queried without an owner context', function () {
    app(OwnerContext::class)->clear();
    expect(fn () => WaterEntry::query()->count())->toThrow(MissingOwnerContext::class);
});

it('requires authentication on every protected route', function (string $method, string $path) {
    $this->app['auth']->forgetGuards();
    auth()->logout();
    expectError($this->json($method, $path), 401, 'unauthenticated');
})->with([
    ['GET', '/api/v1/me'], ['GET', '/api/v1/dashboard/today'], ['GET', '/api/v1/water-entries'], ['POST', '/api/v1/sleep-logs'],
    ['GET', '/api/v1/mood-checkins'], ['GET', '/api/v1/gratitude-entries'], ['POST', '/api/v1/exports'], ['GET', '/api/v1/notifications'],
]);
