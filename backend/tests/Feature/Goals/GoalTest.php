<?php

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Phase 08 — goals. FR-GOAL-001..004, US-060..062. */
afterEach(fn () => CarbonImmutable::setTestNow());

function newGoal(array $overrides = []): array
{
    return test()->postJson('/api/v1/goals', ['title' => 'Run a 10k', 'progress_method' => 'milestones', ...$overrides])->assertCreated()->json('data');
}

it('creates a milestone goal and shows 25 % with one of four checked (US-060 AC1)', function () {
    member();
    $goal = newGoal(['milestones' => ['Run 3 km', 'Run 5 km', 'Run 8 km', 'Run 10 km'], 'target_date' => '2027-06-01']);
    expect($goal['progress'])->toBe(['percent' => 0, 'milestones_done' => 0, 'milestones_total' => 4])
        ->and(collect($goal['milestones'])->pluck('title')->all())->toBe(['Run 3 km', 'Run 5 km', 'Run 8 km', 'Run 10 km']);
    $checked = $this->putJson("/api/v1/goal-milestones/{$goal['milestones'][0]['id']}/done")->assertOk()->json('data');
    expect($checked['progress']['percent'])->toBe(25);
    $this->putJson("/api/v1/goal-milestones/{$goal['milestones'][0]['id']}/done")->assertOk()->assertJsonPath('data.progress.percent', 25);
    $this->deleteJson("/api/v1/goal-milestones/{$goal['milestones'][0]['id']}/done")->assertOk()->assertJsonPath('data.progress.percent', 0);
});

it('caps numeric progress at 100 % (US-060 AC2) and keeps decimals exact', function () {
    member();
    $goal = newGoal(['title' => 'Run 10 km', 'progress_method' => 'numeric', 'target_value' => 10, 'current_value' => 12, 'unit' => 'km']);
    expect($goal['progress']['percent'])->toBe(100)->and($goal['target_value'])->toBe(10)->and($goal['milestones'])->toBe([]);
    $edited = $this->patchJson("/api/v1/goals/{$goal['id']}", ['title' => 'Run 10 km', 'target_value' => 10, 'current_value' => 3.25, 'unit' => 'km', 'version' => 1])->assertOk()->json('data');
    expect($edited['current_value'])->toBe(3.25)->and($edited['progress']['percent'])->toBe(32);
    expectError($this->postJson("/api/v1/goals/{$goal['id']}/milestones", ['title' => 'Halfway']), 409, 'not_milestone_goal');
    expectError($this->patchJson("/api/v1/goals/{$goal['id']}", ['title' => 'Run', 'version' => 2]), 422, 'validation_failed');
});

it('validates goals (US-060 AC3)', function () {
    member();
    expectError($this->postJson('/api/v1/goals', ['title' => str_repeat('a', 121), 'progress_method' => 'milestones']), 422, 'validation_failed')
        ->assertJsonPath('error.fields.title.0', 'Keep the title to 120 characters or fewer.');
    expectError($this->postJson('/api/v1/goals', ['title' => 'Read', 'progress_method' => 'numeric', 'unit' => 'books']), 422, 'validation_failed')
        ->assertJsonPath('error.fields.target_value.0', 'Set a target greater than 0, like 10.');
    expectError($this->postJson('/api/v1/goals', ['title' => 'Read', 'progress_method' => 'numeric', 'target_value' => 0, 'unit' => 'books']), 422, 'validation_failed');
    expectError($this->postJson('/api/v1/goals', ['title' => 'Read', 'progress_method' => 'numeric', 'target_value' => 12]), 422, 'validation_failed')
        ->assertJsonPath('error.fields.unit.0', 'Add a unit, like km or books.');
    expectError($this->postJson('/api/v1/goals', ['title' => 'Read', 'progress_method' => 'numeric', 'target_value' => 1.12345, 'unit' => 'x']), 422, 'validation_failed');
});

it('orders, renames and removes milestones, renumbering positions', function () {
    member();
    $goal = newGoal(['milestones' => ['A', 'B', 'C']]);
    [$a, $b, $c] = collect($goal['milestones'])->pluck('id')->all();
    $this->putJson("/api/v1/goals/{$goal['id']}/milestone-order", ['milestone_ids' => [$c, $a, $b]])->assertOk()
        ->assertJsonPath('data.milestones.0.title', 'C');
    expectError($this->putJson("/api/v1/goals/{$goal['id']}/milestone-order", ['milestone_ids' => [$c, $a]]), 422, 'invalid_milestone_order');
    $this->patchJson("/api/v1/goal-milestones/{$a}", ['title' => 'A+', 'version' => 1])->assertOk()->assertJsonPath('data.milestones.1.title', 'A+');
    $after = $this->deleteJson("/api/v1/goal-milestones/{$c}")->assertOk()->json('data');
    expect(collect($after['milestones'])->map(fn ($m) => [$m['title'], $m['position']])->all())->toBe([['A+', 0], ['B', 1]]);
    $this->postJson("/api/v1/goals/{$goal['id']}/milestones", ['title' => 'D'])->assertCreated()->assertJsonPath('data.milestones.2.position', 2);
});

it('links habits with their 30-day rate and tasks, and unlinks (US-061 AC1)', function () {
    member(['time_zone' => 'UTC']);
    CarbonImmutable::setTestNow('2026-11-20T08:00:00Z');
    $habit = $this->postJson('/api/v1/habits', ['name' => 'Run', 'completion_type' => 'check', 'schedule' => ['type' => 'daily']])->json('data');
    CarbonImmutable::setTestNow('2026-12-02T08:00:00Z');
    foreach (['2026-11-26', '2026-11-27', '2026-11-28'] as $d) {
        $this->putJson("/api/v1/habits/{$habit['id']}/completions/{$d}")->assertOk();
    }
    $task = $this->postJson('/api/v1/tasks', ['title' => 'Buy shoes', 'due_date' => '2026-12-05'])->json('data');
    $goal = newGoal();
    $this->postJson("/api/v1/goals/{$goal['id']}/links", ['habit_id' => $habit['id']])->assertCreated();
    $this->postJson("/api/v1/goals/{$goal['id']}/links", ['habit_id' => $habit['id']])->assertCreated(); // twice is harmless
    $linked = $this->postJson("/api/v1/goals/{$goal['id']}/links", ['task_id' => $task['id']])->assertCreated()->json('data');
    expect($linked['links']['habits'])->toHaveCount(1)
        ->and($linked['links']['habits'][0])->toMatchArray(['id' => $habit['id'], 'name' => 'Run', 'rate_30' => 25, 'archived' => false]) // 3 of 12 days
        ->and($linked['links']['tasks'][0])->toMatchArray(['id' => $task['id'], 'title' => 'Buy shoes', 'status' => 'open', 'due_date' => '2026-12-05']);
    expectError($this->postJson("/api/v1/goals/{$goal['id']}/links", ['habit_id' => $habit['id'], 'task_id' => $task['id']]), 422, 'validation_failed');
    $this->deleteJson("/api/v1/goal-links/{$linked['links']['tasks'][0]['link_id']}")->assertOk()->assertJsonPath('data.links.tasks', []);
    expect(DB::table('tasks')->count())->toBe(1);
});

it('refuses to link another member habit or task by id (US-061 AC2)', function () {
    member();
    $habit = $this->postJson('/api/v1/habits', ['name' => 'Theirs', 'completion_type' => 'check', 'schedule' => ['type' => 'daily']])->json('data');
    $task = $this->postJson('/api/v1/tasks', ['title' => 'Theirs'])->json('data');
    member();
    $goal = newGoal();
    expectError($this->postJson("/api/v1/goals/{$goal['id']}/links", ['habit_id' => $habit['id']]), 404, 'not_found');
    expectError($this->postJson("/api/v1/goals/{$goal['id']}/links", ['task_id' => $task['id']]), 404, 'not_found');
    expect(DB::table('goal_links')->count())->toBe(0);
});

it('completes, abandons, archives and reactivates goals; lists by status (US-062 AC1)', function () {
    member();
    $goal = newGoal();
    newGoal(['title' => 'Learn guitar']);
    $done = $this->putJson("/api/v1/goals/{$goal['id']}/status", ['status' => 'completed'])->assertOk()->json('data');
    expect($done['status'])->toBe('completed')->and($done['completed_at'])->not->toBeNull();
    expect(collect($this->getJson('/api/v1/goals')->json('data'))->pluck('title')->all())->toBe(['Learn guitar'])
        ->and($this->getJson('/api/v1/goals?status=completed')->json('data.0.completed_at'))->toBe($done['completed_at'])
        ->and($this->getJson('/api/v1/goals')->json('data.0.milestones'))->toBeNull();
    $this->putJson("/api/v1/goals/{$goal['id']}/status", ['status' => 'active'])->assertOk()->assertJsonPath('data.completed_at', null);
    $this->putJson("/api/v1/goals/{$goal['id']}/status", ['status' => 'abandoned'])->assertOk()->assertJsonPath('data.status', 'abandoned');
    expectError($this->putJson("/api/v1/goals/{$goal['id']}/status", ['status' => 'paused']), 422, 'validation_failed');
});

it('deletes a goal and keeps its linked habits and tasks (US-062 AC2)', function () {
    member();
    $goal = newGoal();
    $ids = [];
    foreach (['A', 'B'] as $n) {
        $h = $this->postJson('/api/v1/habits', ['name' => $n, 'completion_type' => 'check', 'schedule' => ['type' => 'daily']])->json('data');
        $this->postJson("/api/v1/goals/{$goal['id']}/links", ['habit_id' => $h['id']])->assertCreated();
        $ids[] = $h['id'];
    }
    foreach (['X', 'Y', 'Z'] as $n) {
        $t = $this->postJson('/api/v1/tasks', ['title' => $n])->json('data');
        $this->postJson("/api/v1/goals/{$goal['id']}/links", ['task_id' => $t['id']])->assertCreated();
    }
    $this->deleteJson("/api/v1/goals/{$goal['id']}")->assertNoContent();
    expectError($this->getJson("/api/v1/goals/{$goal['id']}"), 404, 'not_found');
    expect(DB::table('habits')->count())->toBe(2)->and(DB::table('tasks')->count())->toBe(3)->and(DB::table('goal_links')->count())->toBe(0);
    // Deleting a linked habit removes only its link.
    $goal = newGoal();
    $this->postJson("/api/v1/goals/{$goal['id']}/links", ['habit_id' => $ids[0]])->assertCreated();
    $this->deleteJson("/api/v1/habits/{$ids[0]}")->assertNoContent();
    $this->getJson("/api/v1/goals/{$goal['id']}")->assertOk()->assertJsonPath('data.links.habits', []);
});

it('never lets one member read or change another member goal (NFR-SEC-004)', function () {
    member();
    $goal = newGoal(['milestones' => ['A']]);
    member();
    foreach ([
        ['getJson', "/api/v1/goals/{$goal['id']}"],
        ['patchJson', "/api/v1/goals/{$goal['id']}", ['title' => 'Mine', 'version' => 1]],
        ['putJson', "/api/v1/goals/{$goal['id']}/status", ['status' => 'completed']],
        ['postJson', "/api/v1/goals/{$goal['id']}/milestones", ['title' => 'Mine']],
        ['putJson', "/api/v1/goal-milestones/{$goal['milestones'][0]['id']}/done"],
        ['deleteJson', "/api/v1/goal-milestones/{$goal['milestones'][0]['id']}"],
        ['deleteJson', "/api/v1/goals/{$goal['id']}"],
    ] as $case) {
        [$method, $url, $body] = $case + [2 => []];
        expectError($this->{$method}($url, $body), 404, 'not_found');
    }
    expect($this->getJson('/api/v1/goals')->json('data'))->toBe([]);
});
