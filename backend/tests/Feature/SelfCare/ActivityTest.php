<?php

use App\Domain\Identity\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Phase 07 — activity / exercise. US-023, FR-PHY-003. */
afterEach(fn () => CarbonImmutable::setTestNow());

it('logs, edits and deletes an activity on the local date of its start', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T23:30:00Z'); // 07:30 on 2 Dec in Manila
    $id = $this->postJson('/api/v1/activities', ['type_code' => 'walk', 'started_at' => '2026-12-01T22:30:00Z', 'duration_minutes' => 30, 'intensity' => 'moderate'])
        ->assertCreated()->assertJsonPath('data.local_date', '2026-12-02')->assertJsonPath('data.type_name', 'Walk')->assertJsonPath('data.version', 1)
        ->json('data.id');

    $this->patchJson("/api/v1/activities/{$id}", ['type_code' => 'walk', 'started_at' => '2026-12-01T22:30:00Z', 'duration_minutes' => 45, 'distance_m' => 4000, 'intensity' => 'high', 'version' => 1])
        ->assertOk()->assertJsonPath('data.duration_minutes', 45)->assertJsonPath('data.distance_m', 4000)->assertJsonPath('data.version', 2);
    expectError($this->patchJson("/api/v1/activities/{$id}", ['type_code' => 'run', 'started_at' => '2026-12-01T22:30:00Z', 'duration_minutes' => 10, 'intensity' => 'low', 'version' => 1]), 409, 'version_conflict')
        ->assertJsonPath('error.current.duration_minutes', 45);

    $this->getJson('/api/v1/activities')->assertOk()->assertJsonCount(1, 'data');
    $this->deleteJson("/api/v1/activities/{$id}")->assertNoContent();
    expect(DB::table('activities')->count())->toBe(0);
});

it('uses a custom type and refuses to delete it while activities use it', function () {
    member();
    $type = $this->postJson('/api/v1/activity-types', ['name' => 'Climbing'])->assertCreated()->json('data.id');
    expectError($this->postJson('/api/v1/activity-types', ['name' => 'climbing']), 422, 'validation_failed');
    $this->getJson('/api/v1/activity-types')->assertJsonPath('data.custom.0.name', 'Climbing');

    $activity = $this->postJson('/api/v1/activities', ['custom_type_id' => $type, 'started_at' => now()->subHour()->toIso8601String(), 'duration_minutes' => 60, 'intensity' => 'high'])
        ->assertCreated()->assertJsonPath('data.type_name', 'Climbing')->json('data.id');
    expectError($this->deleteJson("/api/v1/activity-types/{$type}"), 409, 'type_in_use');
    $this->deleteJson("/api/v1/activities/{$activity}")->assertNoContent();
    $this->deleteJson("/api/v1/activity-types/{$type}")->assertNoContent();
});

it('validates type, duration, intensity, future time and the backfill window', function (array $body, int $status, string $code) {
    member();
    expectError($this->postJson('/api/v1/activities', [
        'type_code' => 'walk', 'started_at' => now()->subHour()->toIso8601String(), 'duration_minutes' => 30, 'intensity' => 'low', ...$body,
    ]), $status, $code);
})->with([
    'no type' => [['type_code' => null], 422, 'validation_failed'],
    'both types' => [['custom_type_id' => '01a230d5-b5a3-709f-855d-09b1cfc740b1'], 422, 'validation_failed'],
    'zero minutes' => [['duration_minutes' => 0], 422, 'validation_failed'],
    'over a day' => [['duration_minutes' => 1441], 422, 'validation_failed'],
    'bad intensity' => [['intensity' => 'extreme'], 422, 'validation_failed'],
    'future' => [['started_at' => now()->addHour()->toIso8601String()], 422, 'future_date'],
    'too old' => [['started_at' => now()->subDays(9)->toIso8601String()], 422, 'outside_backfill_window'],
]);

it('keeps activities private to their owner', function () {
    $b = User::factory()->create();
    $this->actingAs($b);
    $bType = $this->postJson('/api/v1/activity-types', ['name' => 'B type'])->json('data.id');
    $bActivity = $this->postJson('/api/v1/activities', ['type_code' => 'yoga', 'started_at' => now()->subHour()->toIso8601String(), 'duration_minutes' => 20, 'intensity' => 'low', 'note' => 'B note'])->json('data.id');

    member();
    expectError($this->patchJson("/api/v1/activities/{$bActivity}", ['type_code' => 'yoga', 'started_at' => now()->subHour()->toIso8601String(), 'duration_minutes' => 1, 'intensity' => 'low', 'version' => 1]), 404, 'not_found');
    expectError($this->deleteJson("/api/v1/activities/{$bActivity}"), 404, 'not_found');
    expectError($this->deleteJson("/api/v1/activity-types/{$bType}"), 404, 'not_found');
    expectError($this->postJson('/api/v1/activities', ['custom_type_id' => $bType, 'started_at' => now()->subHour()->toIso8601String(), 'duration_minutes' => 20, 'intensity' => 'low']), 422, 'validation_failed');
    expect($this->getJson('/api/v1/activities')->getContent())->not->toContain('B note');
    expect($this->getJson('/api/v1/activity-types')->getContent())->not->toContain('B type');
});
