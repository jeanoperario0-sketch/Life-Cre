<?php

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Phase 07 R1: US-020, 021, 022, 040, 041, 042, 013 — FR-PHY-001, 002, FR-EMO-001, 002, FR-JRN-001, FR-CORE-012. */
afterEach(fn () => CarbonImmutable::setTestNow());

describe('water (FR-PHY-001)', function () {
    it('adds, edits and deletes entries and reports the day against the goal', function () {
        member();
        $id = $this->postJson('/api/v1/water-entries', ['amount_ml' => 250])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/water-entries', ['amount_ml' => 500])->assertCreated();
        $this->getJson('/api/v1/water/day')->assertOk()->assertJsonPath('data.total_ml', 750)->assertJsonPath('data.goal_ml', 2000)->assertJsonPath('data.goal_is_default', true);

        $this->patchJson("/api/v1/water-entries/{$id}", ['amount_ml' => 300, 'version' => 1])->assertOk()->assertJsonPath('data.version', 2);
        $this->getJson('/api/v1/water/day')->assertJsonPath('data.total_ml', 800);
        $this->deleteJson("/api/v1/water-entries/{$id}")->assertNoContent();
        $this->getJson('/api/v1/water/day')->assertJsonPath('data.total_ml', 500);
    });

    it('rejects stale edits with version_conflict and the current record', function () {
        member();
        $id = $this->postJson('/api/v1/water-entries', ['amount_ml' => 250])->json('data.id');
        $this->patchJson("/api/v1/water-entries/{$id}", ['amount_ml' => 300, 'version' => 1])->assertOk();
        expectError($this->patchJson("/api/v1/water-entries/{$id}", ['amount_ml' => 400, 'version' => 1]), 409, 'version_conflict')
            ->assertJsonPath('error.current.amount_ml', 300)->assertJsonPath('error.current.version', 2);
    });

    it('accepts backfill within the window and rejects older or future dates', function () {
        member();
        $today = CarbonImmutable::now('Asia/Manila');
        $this->postJson('/api/v1/water-entries', ['amount_ml' => 250, 'local_date' => $today->subDays(7)->toDateString()])->assertCreated();
        expectError($this->postJson('/api/v1/water-entries', ['amount_ml' => 250, 'local_date' => $today->subDays(8)->toDateString()]), 422, 'outside_backfill_window')
            ->assertJsonPath('error.fields.local_date.0', 'You can add entries for the last 7 days only.');
        expectError($this->postJson('/api/v1/water-entries', ['amount_ml' => 250, 'local_date' => $today->addDays(2)->toDateString()]), 422, 'future_date');
    });

    it('applies a goal from today on and keeps the goal that applied to past days', function () {
        member();
        $yesterday = CarbonImmutable::now('Asia/Manila')->subDay()->toDateString();
        $this->putJson('/api/v1/water/goal', ['daily_goal_ml' => 2500])->assertOk();
        $this->getJson('/api/v1/water/day')->assertJsonPath('data.goal_ml', 2500);
        $this->getJson("/api/v1/water/day?date={$yesterday}")->assertJsonPath('data.goal_ml', 2000);
        expectError($this->putJson('/api/v1/water/goal', ['daily_goal_ml' => 0]), 422, 'validation_failed');
    });

    it('counts the entry on the member\'s local date, not the server date', function () {
        member(['time_zone' => 'Pacific/Kiritimati']); // UTC+14
        CarbonImmutable::setTestNow('2026-12-01T11:30:00Z'); // already 2 Dec 01:30 local
        $this->postJson('/api/v1/water-entries', ['amount_ml' => 250])->assertCreated()->assertJsonPath('data.local_date', '2026-12-02');
    });

    it('replays a create with the same Idempotency-Key instead of duplicating it', function () {
        member();
        $first = $this->withHeader('Idempotency-Key', 'tap-123456')->postJson('/api/v1/water-entries', ['amount_ml' => 250])->assertCreated();
        $second = $this->withHeader('Idempotency-Key', 'tap-123456')->postJson('/api/v1/water-entries', ['amount_ml' => 250])->assertCreated();
        expect($second->json('data.id'))->toBe($first->json('data.id'))->and(DB::table('water_entries')->count())->toBe(1);
        expectError($this->withHeader('Idempotency-Key', 'tap-123456')->postJson('/api/v1/water-entries', ['amount_ml' => 999]), 409, 'idempotency_key_reused');
    });
});

describe('sleep (FR-PHY-002)', function () {
    it('computes duration across midnight and files it under the wake-up date', function () {
        member();
        CarbonImmutable::setTestNow('2026-12-02T03:00:00Z'); // 11:00 Manila
        $this->postJson('/api/v1/sleep-logs', ['bed_at' => '2026-12-01T15:30:00Z', 'wake_at' => '2026-12-01T23:00:00Z', 'quality' => 4])
            ->assertCreated()->assertJsonPath('data.duration_minutes', 450)->assertJsonPath('data.local_date', '2026-12-02');
    });

    it('rejects overlapping sleep with sleep_overlap, but allows touching periods', function () {
        member();
        CarbonImmutable::setTestNow('2026-12-02T06:00:00Z');
        $this->postJson('/api/v1/sleep-logs', ['bed_at' => '2026-12-01T14:00:00Z', 'wake_at' => '2026-12-01T22:00:00Z', 'quality' => 3])->assertCreated();
        expectError($this->postJson('/api/v1/sleep-logs', ['bed_at' => '2026-12-01T21:00:00Z', 'wake_at' => '2026-12-02T01:00:00Z', 'quality' => 3]), 422, 'sleep_overlap');
        $this->postJson('/api/v1/sleep-logs', ['bed_at' => '2026-12-01T22:00:00Z', 'wake_at' => '2026-12-02T01:00:00Z', 'quality' => 2])->assertCreated();
    });

    it('validates ranges and wording', function (array $body, string $field) {
        member();
        CarbonImmutable::setTestNow('2026-12-02T06:00:00Z');
        expectError($this->postJson('/api/v1/sleep-logs', $body), 422, 'validation_failed')->assertJsonStructure(['error' => ['fields' => [$field]]]);
    })->with([
        'quality 6' => [['bed_at' => '2026-12-01T14:00:00Z', 'wake_at' => '2026-12-01T22:00:00Z', 'quality' => 6], 'quality'],
        'wake before bed' => [['bed_at' => '2026-12-01T22:00:00Z', 'wake_at' => '2026-12-01T14:00:00Z', 'quality' => 3], 'wake_at'],
        'over 24 hours' => [['bed_at' => '2026-11-30T10:00:00Z', 'wake_at' => '2026-12-01T22:00:00Z', 'quality' => 3], 'wake_at'],
        'note too long' => [['bed_at' => '2026-12-01T14:00:00Z', 'wake_at' => '2026-12-01T22:00:00Z', 'quality' => 3, 'note' => str_repeat('x', 1001)], 'note'],
    ]);
});

describe('mood and emotions (FR-EMO-001)', function () {
    it('logs several check-ins a day with predefined and custom tags', function () {
        member();
        $tag = $this->postJson('/api/v1/emotion-tags', ['name' => 'Rested'])->assertCreated()->json('data.id');
        expectError($this->postJson('/api/v1/emotion-tags', ['name' => 'rested']), 422, 'validation_failed');

        $this->postJson('/api/v1/mood-checkins', ['mood' => 4, 'tags' => [['code' => 'calm'], ['emotion_tag_id' => $tag]]])
            ->assertCreated()->assertJsonPath('data.label', 'Good')->assertJsonCount(2, 'data.tags');
        $this->postJson('/api/v1/mood-checkins', ['mood' => 2])->assertCreated();
        $this->getJson('/api/v1/mood-checkins')->assertOk()->assertJsonCount(2, 'data');
    });

    it('edits and deletes a check-in, and rejects out-of-range values', function () {
        member();
        $id = $this->postJson('/api/v1/mood-checkins', ['mood' => 2])->json('data.id');
        $this->patchJson("/api/v1/mood-checkins/{$id}", ['mood' => 3, 'version' => 1])->assertOk()->assertJsonPath('data.mood', 3);
        expectError($this->postJson('/api/v1/mood-checkins', ['mood' => 6]), 422, 'validation_failed')
            ->assertJsonPath('error.fields.mood.0', 'Choose how you feel: Low, Meh, Okay, Good or Great.');
        $this->deleteJson("/api/v1/mood-checkins/{$id}")->assertNoContent();
        expectError($this->deleteJson("/api/v1/mood-checkins/{$id}"), 404, 'not_found');
    });

    it('returns no interpretation, score or advice with a low mood (FR-EMO-005)', function () {
        member();
        $response = $this->postJson('/api/v1/mood-checkins', ['mood' => 1])->assertCreated();
        expect(array_keys($response->json('data')))->toBe(['id', 'mood', 'label', 'note', 'occurred_at', 'local_date', 'tags', 'version']);
    });
});

describe('gratitude and journal links (FR-EMO-002, FR-JRN-001)', function () {
    it('saves one to three items as a gratitude journal entry linked to the member\'s mood', function () {
        member();
        $mood = $this->postJson('/api/v1/mood-checkins', ['mood' => 4])->json('data.id');
        $entry = $this->postJson('/api/v1/gratitude-entries', ['items' => ['Sun after rain', '  ', 'Call with Mum'], 'mood_checkin_id' => $mood])
            ->assertCreated()->assertJsonPath('data.items', ['Sun after rain', 'Call with Mum'])->assertJsonPath('data.mood_checkin_id', $mood)->json('data.id');
        expect(DB::table('journal_entries')->where('id', $entry)->value('entry_type'))->toBe('gratitude');
    });

    it('rejects zero or four items', function (array $items) {
        member();
        expectError($this->postJson('/api/v1/gratitude-entries', ['items' => $items]), 422, 'validation_failed');
    })->with([[[]], [['  ']], [['a', 'b', 'c', 'd']]]);

    it('keeps the entry and clears the link when the mood check-in is deleted', function () {
        member();
        $mood = $this->postJson('/api/v1/mood-checkins', ['mood' => 4])->json('data.id');
        $entry = $this->postJson('/api/v1/gratitude-entries', ['items' => ['Tea'], 'mood_checkin_id' => $mood])->json('data.id');
        $this->deleteJson("/api/v1/mood-checkins/{$mood}")->assertNoContent();
        expect(DB::table('journal_entries')->where('id', $entry)->value('mood_checkin_id'))->toBeNull();
    });
});

describe('Today (FR-CORE-012)', function () {
    it('summarises water, mood, journal and money', function () {
        member();
        $this->postJson('/api/v1/water-entries', ['amount_ml' => 750]);
        $this->postJson('/api/v1/mood-checkins', ['mood' => 3]);
        $this->postJson('/api/v1/gratitude-entries', ['items' => ['Tea']]);

        $this->getJson('/api/v1/dashboard/today')->assertOk()
            ->assertJsonPath('data.water', ['total_ml' => 750, 'goal_ml' => 2000])
            ->assertJsonPath('data.mood.latest.mood', 3)
            ->assertJsonPath('data.journal.entry_written', true)
            ->assertJsonPath('data.journal.prompt', null)
            ->assertJsonPath('data.habits', ['due_count' => 0, 'completed_count' => 0, 'items' => []]) // built in Phase 08; no habits yet
            ->assertJsonPath('data.money.spent', ['amount_minor' => 0, 'currency' => 'PHP']);   // built in Phase 10; nothing spent yet
    });

    it('omits hidden areas (FR-CORE-011)', function () {
        member();
        $this->putJson('/api/v1/me/modules', ['visible_modules' => ['habits', 'money']])->assertOk()
            ->assertJsonPath('data.visible_modules', ['habits', 'money']);
        $this->getJson('/api/v1/dashboard/today')->assertJsonPath('data.water', null)->assertJsonPath('data.mood', null)->assertJsonPath('data.journal', null);
    });
});
