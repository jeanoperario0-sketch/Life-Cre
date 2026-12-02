<?php

use App\Domain\Identity\Models\User;
use Carbon\CarbonImmutable;

/** Phase 07 — care routines. US-024, FR-PHY-004. */
afterEach(fn () => CarbonImmutable::setTestNow());

function eveningSkincare(): array
{
    return test()->postJson('/api/v1/care-routines', [
        'name' => 'Evening skincare',
        'time_of_day' => 'evening',
        'weekdays' => [1, 2, 3, 4, 5, 6, 7],
        'steps' => ['Cleanse', 'Tone', 'Serum', 'Moisturise'],
    ])->assertCreated()->json('data');
}

it('shows per-day completion and starts each new local day unchecked (AC1, AC3)', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T12:00:00Z'); // 20:00 Manila, 1 Dec
    $routine = eveningSkincare();
    expect($routine['weekdays'])->toBe([1, 2, 3, 4, 5, 6, 7])
        ->and($routine['completion'])->toBe(['checked' => 0, 'total' => 4, 'percent' => 0]);

    foreach (array_slice($routine['steps'], 0, 3) as $step) {
        $last = $this->putJson("/api/v1/care-routine-steps/{$step['id']}/checks/2026-12-01")->assertOk();
    }
    $last->assertJsonPath('data.completion.percent', 75)->assertJsonPath('data.steps.0.checked', true)->assertJsonPath('data.steps.3.checked', false);
    // Checking twice is harmless.
    $this->putJson("/api/v1/care-routine-steps/{$routine['steps'][0]['id']}/checks/2026-12-01")->assertJsonPath('data.completion.checked', 3);

    CarbonImmutable::setTestNow('2026-12-01T16:30:00Z'); // 00:30 Manila, 2 Dec
    $this->getJson('/api/v1/care-routines')->assertJsonPath('data.0.date', '2026-12-02')->assertJsonPath('data.0.completion.percent', 0);
    $this->getJson('/api/v1/care-routines?date=2026-12-01')->assertJsonPath('data.0.completion.percent', 75);

    $this->deleteJson("/api/v1/care-routine-steps/{$routine['steps'][0]['id']}/checks/2026-12-01")->assertJsonPath('data.completion.percent', 50);
});

it('keeps past completion when a step is removed, and keeps at least one step', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T12:00:00Z');
    $routine = eveningSkincare();
    foreach (array_slice($routine['steps'], 0, 2) as $step) {
        $this->putJson("/api/v1/care-routine-steps/{$step['id']}/checks/2026-12-01");
    }

    CarbonImmutable::setTestNow('2026-12-02T12:00:00Z');
    $this->deleteJson("/api/v1/care-routine-steps/{$routine['steps'][3]['id']}")->assertOk()->assertJsonPath('data.completion.total', 3);
    $this->postJson("/api/v1/care-routines/{$routine['id']}/steps", ['name' => 'Lip balm'])->assertCreated()
        ->assertJsonPath('data.steps.3.name', 'Lip balm')->assertJsonPath('data.completion.total', 4);
    $this->getJson('/api/v1/care-routines?date=2026-12-01')
        ->assertJsonPath('data.0.completion', ['checked' => 2, 'total' => 4, 'percent' => 50])
        ->assertJsonPath('data.0.steps.3.name', 'Moisturise');
    expectError($this->putJson("/api/v1/care-routine-steps/{$routine['steps'][3]['id']}/checks/2026-12-02"), 422, 'step_not_on_date');

    $one = $this->postJson('/api/v1/care-routines', ['name' => 'Floss', 'time_of_day' => 'night', 'weekdays' => [1], 'steps' => ['Floss']])->json('data');
    expectError($this->deleteJson("/api/v1/care-routine-steps/{$one['steps'][0]['id']}"), 409, 'routine_needs_step');
});

it('persists a new step order and rejects a stale or partial order (AC2)', function () {
    member();
    $routine = eveningSkincare();
    $ids = array_column($routine['steps'], 'id');
    $reversed = array_reverse($ids);

    $this->putJson("/api/v1/care-routines/{$routine['id']}/step-order", ['step_ids' => $reversed, 'version' => 1])
        ->assertOk()->assertJsonPath('data.version', 2)->assertJsonPath('data.steps.0.name', 'Moisturise');
    $this->getJson('/api/v1/care-routines')->assertJsonPath('data.0.steps.0.id', $reversed[0])->assertJsonPath('data.0.steps.3.id', $reversed[3]);

    expectError($this->putJson("/api/v1/care-routines/{$routine['id']}/step-order", ['step_ids' => $ids, 'version' => 1]), 409, 'version_conflict');
    expectError($this->putJson("/api/v1/care-routines/{$routine['id']}/step-order", ['step_ids' => array_slice($ids, 1), 'version' => 2]), 422, 'invalid_step_order');
});

it('edits, archives and deletes routines', function () {
    member();
    $routine = eveningSkincare();
    $this->patchJson("/api/v1/care-routines/{$routine['id']}", ['name' => 'Night skincare', 'time_of_day' => 'night', 'weekdays' => [1, 3, 5], 'version' => 1])
        ->assertOk()->assertJsonPath('data.name', 'Night skincare')->assertJsonPath('data.weekdays', [1, 3, 5]);
    $this->patchJson("/api/v1/care-routine-steps/{$routine['steps'][0]['id']}", ['name' => 'Double cleanse', 'version' => 1])
        ->assertOk()->assertJsonPath('data.steps.0.name', 'Double cleanse');

    $this->postJson("/api/v1/care-routines/{$routine['id']}/archive")->assertNoContent();
    $this->getJson('/api/v1/care-routines')->assertJsonCount(0, 'data');
    expectError($this->putJson("/api/v1/care-routine-steps/{$routine['steps'][1]['id']}/checks/".now()->toDateString()), 409, 'routine_archived');

    $this->deleteJson("/api/v1/care-routines/{$routine['id']}")->assertNoContent();
    expectError($this->deleteJson("/api/v1/care-routines/{$routine['id']}"), 404, 'not_found');
});

it('validates routines and check dates', function (array $body) {
    member();
    expectError($this->postJson('/api/v1/care-routines', ['name' => 'AM', 'time_of_day' => 'morning', 'weekdays' => [1], 'steps' => ['Wash'], ...$body]), 422, 'validation_failed');
})->with([
    'blank name' => [['name' => ' ']],
    'bad time of day' => [['time_of_day' => 'dawn']],
    'no days' => [['weekdays' => []]],
    'day 8' => [['weekdays' => [8]]],
    'repeated day' => [['weekdays' => [2, 2]]],
    'no steps' => [['steps' => []]],
    'blank step' => [['steps' => ['  ']]],
]);

it('rejects checks outside the backfill window or in the future', function () {
    member();
    $step = eveningSkincare()['steps'][0]['id'];
    expectError($this->putJson("/api/v1/care-routine-steps/{$step}/checks/".now()->addDays(3)->toDateString()), 422, 'future_date');
    expectError($this->putJson("/api/v1/care-routine-steps/{$step}/checks/".now()->subDays(30)->toDateString()), 422, 'outside_backfill_window');
});

it('keeps routines, steps and checks private to their owner', function () {
    $this->actingAs(User::factory()->create());
    $b = eveningSkincare();
    $bStep = $b['steps'][0]['id'];
    $today = now()->toDateString();

    member();
    $this->getJson('/api/v1/care-routines')->assertJsonCount(0, 'data');
    expectError($this->patchJson("/api/v1/care-routines/{$b['id']}", ['name' => 'x', 'time_of_day' => 'any', 'weekdays' => [1], 'version' => 1]), 404, 'not_found');
    expectError($this->postJson("/api/v1/care-routines/{$b['id']}/archive"), 404, 'not_found');
    expectError($this->deleteJson("/api/v1/care-routines/{$b['id']}"), 404, 'not_found');
    expectError($this->putJson("/api/v1/care-routines/{$b['id']}/step-order", ['step_ids' => [$bStep], 'version' => 1]), 404, 'not_found');
    expectError($this->postJson("/api/v1/care-routines/{$b['id']}/steps", ['name' => 'x']), 404, 'not_found');
    expectError($this->patchJson("/api/v1/care-routine-steps/{$bStep}", ['name' => 'x', 'version' => 1]), 404, 'not_found');
    expectError($this->deleteJson("/api/v1/care-routine-steps/{$bStep}"), 404, 'not_found');
    expectError($this->putJson("/api/v1/care-routine-steps/{$bStep}/checks/{$today}"), 404, 'not_found');
    expectError($this->deleteJson("/api/v1/care-routine-steps/{$bStep}/checks/{$today}"), 404, 'not_found');
});
