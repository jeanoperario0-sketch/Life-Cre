<?php

use Illuminate\Support\Facades\DB;

/* Personal development (FR-DEV-001..003, FR-MEN-003). CR-03 learning goals are not built. */

it('tracks skills with levels, archives and restores them, and totals learning time', function () {
    member(['time_zone' => 'UTC']);
    $skill = $this->postJson('/api/v1/skills', ['name' => 'Spanish', 'current_level' => 2, 'target_level' => 4])->assertCreated()->json('data');
    expect($skill['minutes_total'])->toBe(0);
    expectError($this->postJson('/api/v1/skills', ['name' => 'X', 'current_level' => 0, 'target_level' => 6]), 422, 'validation_failed');

    $this->postJson('/api/v1/learning-sessions', ['skill_id' => $skill['id'], 'local_date' => '2026-12-01', 'duration_minutes' => 30])->assertCreated();
    $this->postJson('/api/v1/learning-sessions', ['skill_id' => $skill['id'], 'local_date' => '2026-12-02', 'duration_minutes' => 15, 'note' => 'verbs'])->assertCreated();
    $listed = $this->getJson('/api/v1/skills')->json('data.0');
    expect($listed['minutes_total'])->toBe(45)->and($listed['last_session_on'])->toBe('2026-12-02');
    expectError($this->postJson('/api/v1/learning-sessions', ['local_date' => '2026-12-01', 'duration_minutes' => 5]), 422, 'validation_failed');

    $this->postJson("/api/v1/skills/{$skill['id']}/archive")->assertOk();
    expect($this->getJson('/api/v1/skills')->json('data'))->toBe([])
        ->and($this->getJson('/api/v1/skills?archived=1')->json('data.0.id'))->toBe($skill['id']);
    $this->postJson("/api/v1/skills/{$skill['id']}/restore")->assertOk()->assertJsonPath('data.archived_at', null);
    $this->patchJson("/api/v1/skills/{$skill['id']}", ['current_level' => 3, 'version' => 1])->assertOk()->assertJsonPath('data.current_level', 3);

    $this->deleteJson("/api/v1/skills/{$skill['id']}")->assertNoContent();
    expect(DB::table('learning_sessions')->count())->toBe(0);
});

it('computes course and reading progress from counts or a percent and clears the other mode', function () {
    member();
    $course = $this->postJson('/api/v1/courses', ['title' => 'Statistics', 'status' => 'in_progress', 'progress_mode' => 'lessons', 'lessons_done' => 3, 'lessons_total' => 8, 'url' => 'https://example.test/c'])
        ->assertCreated()->json('data');
    expect($course['percent'])->toBe(37);
    expectError($this->patchJson("/api/v1/courses/{$course['id']}", ['lessons_done' => 9, 'version' => 1]), 422, 'validation_failed');
    $switched = $this->patchJson("/api/v1/courses/{$course['id']}", ['progress_mode' => 'percent', 'progress_percent' => 50, 'version' => 1])->assertOk()->json('data');
    expect($switched['percent'])->toBe(50)->and($switched['lessons_done'])->toBeNull()->and($switched['lessons_total'])->toBeNull();
    expectError($this->patchJson("/api/v1/courses/{$course['id']}", ['started_on' => '2026-12-02', 'finished_on' => '2026-12-01', 'version' => 2]), 422, 'validation_failed');
    expectError($this->postJson('/api/v1/courses', ['title' => 'Bad', 'status' => 'planned', 'progress_mode' => 'percent', 'progress_percent' => 10, 'url' => 'javascript:alert(1)']), 422, 'validation_failed');

    $book = $this->postJson('/api/v1/library-items', ['title' => 'Middlemarch', 'item_type' => 'book', 'status' => 'in_progress', 'progress_mode' => 'pages', 'current_page' => 200, 'total_pages' => 800, 'rating' => 5])
        ->assertCreated()->json('data');
    expect($book['percent'])->toBe(25);
    $this->patchJson("/api/v1/library-items/{$book['id']}", ['status' => 'finished', 'version' => 1])->assertOk()->assertJsonPath('data.percent', 25);
});

it("keeps member A's growth records away from member B", function () {
    member();
    $skill = $this->postJson('/api/v1/skills', ['name' => 'Piano', 'current_level' => 1, 'target_level' => 3])->json('data');
    $book = $this->postJson('/api/v1/library-items', ['title' => 'Dune', 'item_type' => 'book', 'status' => 'want', 'progress_mode' => 'percent', 'progress_percent' => 0])->json('data');
    $session = $this->postJson('/api/v1/learning-sessions', ['skill_id' => $skill['id'], 'local_date' => '2026-12-01', 'duration_minutes' => 10])->json('data');

    member();
    $this->patchJson("/api/v1/skills/{$skill['id']}", ['name' => 'x', 'version' => 1])->assertNotFound();
    $this->deleteJson("/api/v1/library-items/{$book['id']}")->assertNotFound();
    $this->postJson("/api/v1/skills/{$skill['id']}/archive")->assertNotFound();
    $this->deleteJson("/api/v1/learning-sessions/{$session['id']}")->assertNotFound();
    expectError($this->postJson('/api/v1/learning-sessions', ['skill_id' => $skill['id'], 'local_date' => '2026-12-01', 'duration_minutes' => 10]), 422, 'validation_failed');
    expect($this->getJson('/api/v1/skills')->json('data'))->toBe([])
        ->and($this->getJson('/api/v1/library-items')->json('data'))->toBe([])
        ->and($this->getJson("/api/v1/learning-sessions?skill_id={$skill['id']}")->json('data'))->toBe([]);
});
