<?php

use App\Domain\Identity\Models\User;
use Carbon\CarbonImmutable;

/** Phase 07 — nutrition notes. US-025, FR-PHY-005, EX-05. */
afterEach(fn () => CarbonImmutable::setTestNow());

it('logs, edits and deletes a meal note on the local date of the meal', function () {
    member(['time_zone' => 'Asia/Manila']);
    CarbonImmutable::setTestNow('2026-12-01T06:00:00Z'); // 14:00 Manila
    $id = $this->postJson('/api/v1/meals', ['meal_type' => 'lunch', 'eaten_at' => '2026-12-01T04:30:00Z', 'description' => 'Rice and vegetables'])
        ->assertCreated()->assertJsonPath('data.local_date', '2026-12-01')->assertJsonPath('data.version', 1)->json('data.id');

    $this->patchJson("/api/v1/meals/{$id}", ['meal_type' => 'lunch', 'eaten_at' => '2026-12-01T04:30:00Z', 'description' => 'Rice, vegetables and tea', 'version' => 1])
        ->assertOk()->assertJsonPath('data.description', 'Rice, vegetables and tea');
    expectError($this->patchJson("/api/v1/meals/{$id}", ['meal_type' => 'snack', 'eaten_at' => '2026-12-01T04:30:00Z', 'description' => 'x', 'version' => 1]), 409, 'version_conflict');

    $this->getJson('/api/v1/meals?from=2026-12-01&to=2026-12-01')->assertOk()->assertJsonCount(1, 'data');
    $this->deleteJson("/api/v1/meals/{$id}")->assertNoContent();
    $this->getJson('/api/v1/meals')->assertJsonCount(0, 'data');
});

it('returns no calorie or nutrient values (EX-05)', function () {
    member();
    $data = $this->postJson('/api/v1/meals', ['meal_type' => 'breakfast', 'eaten_at' => now()->subHour()->toIso8601String(), 'description' => 'Oats'])->json('data');
    expect(array_keys($data))->toBe(['id', 'meal_type', 'eaten_at', 'local_date', 'description', 'version']);
});

it('validates type, text, future time and backfill window', function (array $body, string $code) {
    member();
    expectError($this->postJson('/api/v1/meals', ['meal_type' => 'dinner', 'eaten_at' => now()->subHour()->toIso8601String(), 'description' => 'Soup', ...$body]), 422, $code);
})->with([
    'bad type' => [['meal_type' => 'brunch'], 'validation_failed'],
    'blank text' => [['description' => '   '], 'validation_failed'],
    'too long' => [['description' => str_repeat('x', 1001)], 'validation_failed'],
    'future' => [['eaten_at' => now()->addHours(2)->toIso8601String()], 'future_date'],
    'too old' => [['eaten_at' => now()->subDays(9)->toIso8601String()], 'outside_backfill_window'],
]);

it('keeps meal notes private to their owner', function () {
    $this->actingAs(User::factory()->create());
    $bMeal = $this->postJson('/api/v1/meals', ['meal_type' => 'dinner', 'eaten_at' => now()->subHour()->toIso8601String(), 'description' => 'B private meal'])->json('data.id');

    member();
    expectError($this->patchJson("/api/v1/meals/{$bMeal}", ['meal_type' => 'dinner', 'eaten_at' => now()->subHour()->toIso8601String(), 'description' => 'x', 'version' => 1]), 404, 'not_found');
    expectError($this->deleteJson("/api/v1/meals/{$bMeal}"), 404, 'not_found');
    expect($this->getJson('/api/v1/meals')->getContent())->not->toContain('B private meal');
});
