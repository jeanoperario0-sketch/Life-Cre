<?php

use App\Domain\Identity\Models\User;
use Illuminate\Support\Facades\DB;

/*
 * Phase 09 journal (FR-JRN-001..007, ADR-0008, ADR-0020). Every test that writes text checks the
 * owner-only rule: member B can neither read, change, delete nor find member A's records.
 */

function writeEntry(array $input = []): array
{
    return test()->postJson('/api/v1/journal-entries', [
        'entry_type' => 'free',
        'title' => 'Morning pages',
        'body' => "The walk at **lunch** helped.\n- slept well",
        'tags' => ['Energy', 'walks'],
        ...$input,
    ])->assertCreated()->json('data');
}

describe('entries (FR-JRN-001, 003, 005)', function () {
    it('creates a free entry with tags and a preview, lists newest first and filters by type, tag and date', function () {
        $me = member(['time_zone' => 'Europe/Berlin']);
        $first = writeEntry(['entry_date' => '2026-11-28']);
        $second = writeEntry(['title' => null, 'body' => 'Second', 'tags' => ['work'], 'entry_date' => '2026-11-30']);
        $this->postJson('/api/v1/journal-entries', ['entry_type' => 'gratitude', 'items' => ['Tea', 'Sun'], 'entry_date' => '2026-11-29'])->assertCreated();

        expect($first['preview'])->toBe('The walk at lunch helped.')
            ->and(array_column($first['tags'], 'name'))->toBe(['Energy', 'walks'])
            ->and($first['body'])->toContain('**lunch**');

        $list = $this->getJson('/api/v1/journal-entries')->assertOk()->json('data');
        expect(array_column($list, 'entry_date'))->toBe(['2026-11-30', '2026-11-29', '2026-11-28'])
            ->and($list[0])->not->toHaveKey('body');

        $energy = collect($first['tags'])->firstWhere('name', 'Energy')['id'];
        expect(array_column($this->getJson("/api/v1/journal-entries?tag_id={$energy}")->json('data'), 'id'))->toBe([$first['id']])
            ->and(array_column($this->getJson('/api/v1/journal-entries?type=gratitude')->json('data'), 'entry_type'))->toBe(['gratitude'])
            ->and(count($this->getJson('/api/v1/journal-entries?from=2026-11-29&to=2026-11-30')->json('data')))->toBe(2);

        // Tags are shared and case-insensitive: "energy" reuses "Energy".
        writeEntry(['tags' => ['energy']]);
        expect(DB::table('journal_tags')->where('owner_id', $me->id)->count())->toBe(3);
    });

    it('rejects an empty body, a body over P-10, a future date and more than 10 tags, with messages that never echo the text', function () {
        member(['time_zone' => 'UTC']);
        expectError($this->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => '   ']), 422, 'validation_failed');
        $long = str_repeat('é', (int) config('lifeos.journal_body_max') + 35);
        $r = expectError($this->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => $long]), 422, 'too_long');
        expect($r->getContent())->toContain('35 characters over')->not->toContain('éééé');
        expectError($this->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => 'x', 'entry_date' => now()->addDays(3)->toDateString()]), 422, 'future_date');
        expectError($this->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => 'x', 'tags' => array_map(fn ($i) => "t{$i}", range(1, 11))]), 422, 'validation_failed');
    });

    it('edits with optimistic versions, keeps the type, and deletes permanently', function () {
        member();
        $e = writeEntry();
        $updated = $this->patchJson("/api/v1/journal-entries/{$e['id']}", ['body' => 'Changed', 'tags' => ['walks'], 'version' => 1])->assertOk()->json('data');
        expect($updated['body'])->toBe('Changed')->and($updated['version'])->toBe(2)->and(array_column($updated['tags'], 'name'))->toBe(['walks']);
        expectError($this->patchJson("/api/v1/journal-entries/{$e['id']}", ['body' => 'Stale', 'version' => 1]), 409, 'version_conflict');
        expectError($this->patchJson("/api/v1/journal-entries/{$e['id']}", ['entry_type' => 'gratitude', 'version' => 2]), 422, 'validation_failed');

        $this->deleteJson("/api/v1/journal-entries/{$e['id']}")->assertNoContent();
        expect(DB::table('journal_entries')->where('id', $e['id'])->exists())->toBeFalse()
            ->and(DB::table('journal_entry_tags')->where('journal_entry_id', $e['id'])->exists())->toBeFalse();
        $this->getJson("/api/v1/journal-entries/{$e['id']}")->assertNotFound();
    });

    it("keeps member A's entries, tags, drafts and templates away from member B", function () {
        $a = member();
        $e = writeEntry(['body' => 'A private thought']);
        $this->putJson('/api/v1/journal-drafts/new', ['entry_type' => 'free', 'entry_date' => '2026-12-01', 'body' => 'A draft'])->assertOk();
        $t = $this->postJson('/api/v1/reflection-templates', ['name' => 'Week', 'questions' => ['What went well?']])->assertCreated()->json('data');
        $tag = $e['tags'][0]['id'];

        member();
        $this->getJson("/api/v1/journal-entries/{$e['id']}")->assertNotFound();
        $this->patchJson("/api/v1/journal-entries/{$e['id']}", ['body' => 'x', 'version' => 1])->assertNotFound();
        $this->deleteJson("/api/v1/journal-entries/{$e['id']}")->assertNotFound();
        $this->deleteJson("/api/v1/journal-tags/{$tag}")->assertNotFound();
        $this->patchJson("/api/v1/reflection-templates/{$t['id']}", ['name' => 'x', 'questions' => ['y'], 'version' => 1])->assertNotFound();
        $this->putJson("/api/v1/journal-drafts/{$e['id']}", ['entry_type' => 'free', 'entry_date' => '2026-12-01', 'body' => 'x'])->assertNotFound();
        expect($this->getJson('/api/v1/journal-entries')->json('data'))->toBe([])
            ->and($this->getJson("/api/v1/journal-entries?tag_id={$tag}")->json('data'))->toBe([])
            ->and($this->getJson('/api/v1/journal-tags')->json('data'))->toBe([])
            ->and($this->getJson('/api/v1/reflection-templates')->json('data'))->toBe([])
            ->and($this->getJson('/api/v1/journal-drafts/new')->json('data'))->toBeNull();
        expect(DB::table('journal_entries')->where('owner_id', $a->id)->count())->toBe(1);
    });
});

describe('search (FR-JRN-004, ADR-0008 decrypt-and-match)', function () {
    it('finds every word case-insensitively in titles, bodies, answers, items and tag names, only among the caller\'s entries', function () {
        $a = member();
        writeEntry(['title' => 'Lake day', 'body' => 'Swam in the LAKE with Sam']);
        writeEntry(['title' => null, 'body' => 'Quiet evening', 'tags' => ['lake']]);
        $this->postJson('/api/v1/journal-entries', ['entry_type' => 'gratitude', 'items' => ['Lake swim']])->assertCreated();
        writeEntry(['body' => 'Nothing to see']);

        $hits = $this->postJson('/api/v1/journal-entries/search', ['q' => 'lake'])->assertOk();
        expect($hits->json('data'))->toHaveCount(3)->and($hits->json('meta.complete'))->toBeTrue();
        expect($this->postJson('/api/v1/journal-entries/search', ['q' => 'lake sam'])->json('data'))->toHaveCount(1)
            ->and($this->postJson('/api/v1/journal-entries/search', ['q' => 'lake', 'type' => 'gratitude'])->json('data'))->toHaveCount(1);

        // Member B with the same word finds only their own entry.
        member();
        writeEntry(['body' => 'Lake for B']);
        $b = $this->postJson('/api/v1/journal-entries/search', ['q' => 'lake'])->json('data');
        expect($b)->toHaveCount(1)->and($b[0]['preview'])->toBe('Lake for B');
    });

    it('pages through matches with a cursor and reports an incomplete scan when the scan limit is reached', function () {
        member();
        foreach (range(1, 5) as $i) {
            writeEntry(['body' => "match {$i}", 'entry_date' => sprintf('2026-11-%02d', $i)]);
        }
        $page = $this->postJson('/api/v1/journal-entries/search', ['q' => 'match', 'per_page' => 2])->json();
        expect(array_column($page['data'], 'preview'))->toBe(['match 5', 'match 4'])->and($page['meta']['next_cursor'])->not->toBeNull();
        $next = $this->postJson('/api/v1/journal-entries/search', ['q' => 'match', 'per_page' => 2, 'cursor' => $page['meta']['next_cursor']])->json();
        expect(array_column($next['data'], 'preview'))->toBe(['match 3', 'match 2']);

        config(['lifeos.search_scan_max' => 2]);
        $limited = $this->postJson('/api/v1/journal-entries/search', ['q' => 'nothing'])->json('meta');
        expect($limited['complete'])->toBeFalse()->and($limited['next_cursor'])->not->toBeNull();
        expectError($this->postJson('/api/v1/journal-entries/search', ['q' => 'x']), 422, 'validation_failed');
        expectError($this->postJson('/api/v1/journal-entries/search', ['q' => 'match', 'cursor' => 'garbage']), 422, 'validation_failed');
    });
});

describe('drafts (FR-JRN-006, DATA-006)', function () {
    it('autosaves a new-entry draft, restores it, deletes it when the entry is saved, and purges stale drafts', function () {
        member();
        $this->getJson('/api/v1/journal-drafts/new')->assertOk()->assertJsonPath('data', null);
        $this->putJson('/api/v1/journal-drafts/new', ['entry_type' => 'free', 'entry_date' => '2026-12-01', 'title' => 'T', 'body' => 'half a thought'])->assertOk();
        $this->putJson('/api/v1/journal-drafts/new', ['entry_type' => 'free', 'entry_date' => '2026-12-01', 'title' => 'T', 'body' => 'half a thought, more'])->assertOk();
        expect($this->getJson('/api/v1/journal-drafts/new')->json('data.body'))->toBe('half a thought, more')
            ->and(DB::table('journal_drafts')->count())->toBe(1);

        $e = writeEntry();
        expect(DB::table('journal_drafts')->count())->toBe(0);

        $this->putJson("/api/v1/journal-drafts/{$e['id']}", ['entry_type' => 'free', 'entry_date' => '2026-12-01', 'body' => 'edit in progress'])->assertOk();
        $this->patchJson("/api/v1/journal-entries/{$e['id']}", ['body' => 'saved', 'version' => 1])->assertOk();
        expect(DB::table('journal_drafts')->count())->toBe(0);

        $this->putJson('/api/v1/journal-drafts/new', ['entry_type' => 'free', 'entry_date' => '2026-12-01', 'body' => 'old'])->assertOk();
        $this->travel((int) config('lifeos.journal_draft_days') + 1)->days();
        $this->artisan('lifeos:purge')->assertSuccessful();
        expect(DB::table('journal_drafts')->count())->toBe(0);
    });
});

describe('reflections (ADR-0020)', function () {
    it('saves member templates and reflection entries that keep their own copy of the questions', function () {
        member();
        $t = $this->postJson('/api/v1/reflection-templates', ['name' => 'Weekly', 'questions' => [' What went well? ', 'What will I change?']])->assertCreated()->json('data');
        expect($t['questions'])->toBe(['What went well?', 'What will I change?']);
        expectError($this->postJson('/api/v1/reflection-templates', ['name' => 'Empty', 'questions' => ['  ']]), 422, 'validation_failed');

        $answers = [['question' => 'What went well?', 'answer' => 'The talk'], ['question' => 'What will I change?', 'answer' => '']];
        $e = $this->postJson('/api/v1/journal-entries', ['entry_type' => 'reflection', 'answers' => $answers])->assertCreated()->json('data');
        expect($e['answers'])->toBe($answers)->and($e['preview'])->toBe('The talk');
        expectError($this->postJson('/api/v1/journal-entries', ['entry_type' => 'reflection', 'answers' => [['question' => 'Q', 'answer' => ' ']]]), 422, 'validation_failed');

        $this->deleteJson("/api/v1/reflection-templates/{$t['id']}")->assertNoContent();
        expect($this->getJson("/api/v1/journal-entries/{$e['id']}")->json('data.answers'))->toBe($answers);
    });
});

describe('notes (FR-JRN-007)', function () {
    it('lists pinned notes first, searches them, and keeps them owner-only', function () {
        member();
        $plain = $this->postJson('/api/v1/notes', ['title' => 'Groceries', 'body' => 'oat milk', 'tags' => ['home']])->assertCreated()->json('data');
        $pinned = $this->postJson('/api/v1/notes', ['body' => 'Ideas for the garden', 'is_pinned' => true])->assertCreated()->json('data');
        expect(array_column($this->getJson('/api/v1/notes')->json('data'), 'id'))->toBe([$pinned['id'], $plain['id']])
            ->and($this->getJson('/api/v1/notes')->json('data.0'))->not->toHaveKey('body')
            ->and($this->getJson("/api/v1/notes/{$plain['id']}")->json('data.body'))->toBe('oat milk')
            ->and(array_column($this->postJson('/api/v1/notes/search', ['q' => 'garden'])->json('data'), 'id'))->toBe([$pinned['id']]);
        $this->patchJson("/api/v1/notes/{$plain['id']}", ['is_pinned' => true, 'version' => 1])->assertOk()->assertJsonPath('data.is_pinned', true);

        member();
        $this->getJson("/api/v1/notes/{$plain['id']}")->assertNotFound();
        $this->deleteJson("/api/v1/notes/{$plain['id']}")->assertNotFound();
        expect($this->postJson('/api/v1/notes/search', ['q' => 'garden'])->json('data'))->toBe([])
            ->and($this->getJson('/api/v1/notes')->json('data'))->toBe([]);
    });

    it('removes a deleted tag from entries and notes but keeps them', function () {
        member();
        $e = writeEntry(['tags' => ['home']]);
        $n = $this->postJson('/api/v1/notes', ['body' => 'x', 'tags' => ['Home']])->json('data');
        $tags = $this->getJson('/api/v1/journal-tags')->json('data');
        $home = collect($tags)->firstWhere('name', 'home');
        expect($home['entry_count'])->toBe(1)->and($home['note_count'])->toBe(1);
        $this->deleteJson("/api/v1/journal-tags/{$home['id']}")->assertNoContent();
        expect($this->getJson("/api/v1/journal-entries/{$e['id']}")->json('data.tags'))->not->toContain(['id' => $home['id'], 'name' => 'home'])
            ->and($this->getJson("/api/v1/notes/{$n['id']}")->json('data.tags'))->toBe([]);
    });
});

it('requires sign-in for every journal endpoint', function () {
    foreach (['getJson' => ['/api/v1/journal-entries', '/api/v1/notes', '/api/v1/journal-tags', '/api/v1/reflection-templates', '/api/v1/journal-drafts/new', '/api/v1/skills'],
        'postJson' => ['/api/v1/journal-entries/search', '/api/v1/notes/search']] as $method => $paths) {
        foreach ($paths as $path) {
            expectError($this->{$method}($path, ['q' => 'xx']), 401, 'unauthenticated');
        }
    }
    expect(User::query()->count())->toBe(0);
});
