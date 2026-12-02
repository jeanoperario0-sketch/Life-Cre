<?php

use App\Domain\Identity\Models\User;
use Carbon\CarbonImmutable;

/** Phase 07 — focus sessions. US-030, FR-MEN-001. */
afterEach(fn () => CarbonImmutable::setTestNow());

it('times focus on the server across pause, resume and stop', function () {
    member();
    CarbonImmutable::setTestNow('2026-12-01T01:00:00Z');
    $id = $this->postJson('/api/v1/focus-sessions', ['label' => 'Write report', 'planned_minutes' => 25])
        ->assertCreated()->assertJsonPath('data.state', 'running')->assertJsonPath('data.elapsed_seconds', 0)->json('data.id');

    CarbonImmutable::setTestNow('2026-12-01T01:10:00Z'); // "reload" 10 minutes later
    $this->getJson('/api/v1/focus-sessions/current')->assertJsonPath('data.id', $id)->assertJsonPath('data.elapsed_seconds', 600);

    $this->postJson("/api/v1/focus-sessions/{$id}/pause")->assertOk()->assertJsonPath('data.state', 'paused');
    CarbonImmutable::setTestNow('2026-12-01T01:15:00Z'); // 5 minutes paused
    $this->getJson('/api/v1/focus-sessions/current')->assertJsonPath('data.elapsed_seconds', 600);
    $this->postJson("/api/v1/focus-sessions/{$id}/resume")->assertOk()->assertJsonPath('data.paused_seconds', 300);

    CarbonImmutable::setTestNow('2026-12-01T01:30:00Z');
    $this->postJson("/api/v1/focus-sessions/{$id}/stop")->assertOk()
        ->assertJsonPath('data.state', 'ended')->assertJsonPath('data.elapsed_seconds', 1500); // 30 min wall − 5 min paused (US-030 AC2)
    $this->getJson('/api/v1/focus-sessions/current')->assertJsonPath('data', null);
});

it('stops a paused session and counts the pause', function () {
    member();
    CarbonImmutable::setTestNow('2026-12-01T01:00:00Z');
    $id = $this->postJson('/api/v1/focus-sessions', [])->json('data.id');
    CarbonImmutable::setTestNow('2026-12-01T01:20:00Z');
    $this->postJson("/api/v1/focus-sessions/{$id}/pause");
    CarbonImmutable::setTestNow('2026-12-01T01:50:00Z');
    $this->postJson("/api/v1/focus-sessions/{$id}/stop")->assertJsonPath('data.elapsed_seconds', 1200)->assertJsonPath('data.paused_seconds', 1800);
});

it('allows one unfinished session and rejects invalid transitions', function () {
    member();
    $id = $this->postJson('/api/v1/focus-sessions', [])->assertCreated()->json('data.id');
    expectError($this->postJson('/api/v1/focus-sessions', []), 409, 'focus_running');
    expectError($this->postJson("/api/v1/focus-sessions/{$id}/resume"), 409, 'focus_not_active');
    $this->postJson("/api/v1/focus-sessions/{$id}/stop")->assertOk();
    expectError($this->postJson("/api/v1/focus-sessions/{$id}/stop"), 409, 'focus_not_active');
    $this->postJson('/api/v1/focus-sessions', [])->assertCreated();
    expectError($this->postJson('/api/v1/focus-sessions', ['planned_minutes' => 600]), 422, 'validation_failed');
});

it('keeps focus sessions private to their owner', function () {
    $this->actingAs(User::factory()->create());
    $bId = $this->postJson('/api/v1/focus-sessions', ['label' => 'B secret task'])->json('data.id');

    member();
    foreach (['pause', 'resume', 'stop'] as $action) {
        expectError($this->postJson("/api/v1/focus-sessions/{$bId}/{$action}"), 404, 'not_found');
    }
    expectError($this->deleteJson("/api/v1/focus-sessions/{$bId}"), 404, 'not_found');
    $this->getJson('/api/v1/focus-sessions/current')->assertJsonPath('data', null);
    expect($this->getJson('/api/v1/focus-sessions')->getContent())->not->toContain('B secret task');
    $this->postJson('/api/v1/focus-sessions', [])->assertCreated(); // B's running session does not block A
});
