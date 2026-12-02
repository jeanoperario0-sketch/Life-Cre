<?php

use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Privacy\ExporterRegistry;
use App\Domain\Privacy\Jobs\BuildExport;
use App\Domain\Shared\Contracts\UserDataExporter;
use App\Providers\DomainServiceProvider;
use Database\Factories\UserFactory;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;

/** US-014, US-015 — FR-CORE-013, 014, NFR-BAK-007, ADR-0013. */
beforeEach(function () {
    Notification::fake();
    Storage::fake('exports');
});

function seedOneOfEverything(): void
{
    test()->postJson('/api/v1/water-entries', ['amount_ml' => 250])->assertCreated();
    test()->postJson('/api/v1/sleep-logs', ['bed_at' => now()->subHours(9)->toIso8601String(), 'wake_at' => now()->subHour()->toIso8601String(), 'quality' => 4])->assertCreated();
    $mood = test()->postJson('/api/v1/mood-checkins', ['mood' => 4, 'tags' => [['code' => 'calm']]])->json('data.id');
    test()->postJson('/api/v1/emotion-tags', ['name' => 'Rested'])->assertCreated();
    test()->postJson('/api/v1/gratitude-entries', ['items' => ['Tea'], 'mood_checkin_id' => $mood])->assertCreated();
    test()->putJson('/api/v1/water/goal', ['daily_goal_ml' => 2400])->assertOk();
    // Phase 10 finance.
    test()->postJson('/api/v1/expenses', ['category_id' => test()->getJson('/api/v1/finance-categories?kind=expense')->json('data.0.id'), 'amount' => '12.50'])->assertCreated();
    test()->postJson('/api/v1/incomes', ['category_id' => test()->getJson('/api/v1/finance-categories?kind=income')->json('data.0.id'), 'amount' => '100'])->assertCreated();
    test()->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '300'])->assertOk();
    $goal = test()->postJson('/api/v1/savings-goals', ['name' => 'Trip', 'target_amount' => '500'])->json('data.id');
    test()->postJson("/api/v1/savings-goals/{$goal}/contributions", ['amount' => '5'])->assertCreated();
}

it('builds an owner-only archive with every record, notifies without content, and expires', function () {
    $user = member();
    seedOneOfEverything();

    expectError($this->postJson('/api/v1/exports', ['current_password' => 'wrong']), 422, 'validation_failed');
    $export = $this->postJson('/api/v1/exports', ['current_password' => UserFactory::PASSWORD])->assertStatus(202)->json('data');
    $shown = $this->getJson("/api/v1/exports/{$export['id']}")->assertOk()->json('data');
    expect($shown['status'])->toBe('ready')->and($shown['download_url'])->not->toBeNull();

    $zipPath = tempnam(sys_get_temp_dir(), 'z');
    file_put_contents($zipPath, Storage::disk('exports')->get("exports/{$user->id}/{$export['id']}.zip"));
    $zip = new ZipArchive;
    $zip->open($zipPath);
    foreach (['water_entries', 'water_goals', 'sleep_logs', 'mood_checkins', 'mood_checkin_tags', 'emotion_tags', 'journal_entries', 'finance_categories', 'expenses', 'incomes', 'budgets', 'savings_goals', 'savings_contributions', 'users'] as $table) {
        $section = collect(range(0, $zip->numFiles - 1))->map(fn ($i) => $zip->getNameIndex($i))->first(fn ($n) => str_ends_with($n, "/{$table}.json"));
        expect($section)->not->toBeNull("missing {$table}");
        expect(json_decode($zip->getFromName($section), true))->not->toBeEmpty("empty {$table}");
    }
    $exportedUser = json_decode($zip->getFromName('account/users.json'), true)[0];
    expect(array_keys($exportedUser))->not->toContain('password')
        ->not->toContain('two_factor_secret')->not->toContain('two_factor_recovery_codes')
        ->toContain('email')->toContain('time_zone');

    Notification::assertSentTo($user, AccountNotice::class, fn ($n) => $n->template() === 'export_ready');
    $this->get("/api/v1/exports/{$export['id']}/download")->assertOk()->assertHeader('content-type', 'application/zip');
    expect(DB::table('security_events')->whereIn('event_type', ['export_requested', 'export_downloaded'])->count())->toBe(2);

    $this->travel(25)->hours();
    expectError($this->getJson("/api/v1/exports/{$export['id']}/download"), 410, 'export_expired');
    $this->artisan('lifeos:purge')->assertSuccessful();
    expect(Storage::disk('exports')->exists("exports/{$user->id}/{$export['id']}.zip"))->toBeFalse();
});

it('exports every owned table or lists it as intentionally excluded', function () {
    $owned = collect(DB::select("SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name IN ('owner_id') "))
        ->pluck('table_name')->push('users')->unique();
    $exported = collect(app(ExporterRegistry::class)->exporters())->flatMap->tables();
    $missing = $owned->diff($exported)->diff(DomainServiceProvider::NOT_EXPORTED)->values()->all();
    expect($missing)->toBe([]);
});

it('deletes the account after the cancellation window, leaves a ledger entry and survives a restore', function () {
    $user = member();
    seedOneOfEverything();
    $this->postJson('/api/v1/exports', ['current_password' => UserFactory::PASSWORD])->assertStatus(202);
    $otherUser = User::factory()->create();

    expectError($this->postJson('/api/v1/account/deletion', ['current_password' => UserFactory::PASSWORD, 'confirmation' => 'delete']), 422, 'validation_failed');
    $this->postJson('/api/v1/account/deletion', ['current_password' => UserFactory::PASSWORD, 'confirmation' => 'DELETE'])->assertStatus(202);
    expect($user->fresh()->state)->toBe('pending_deletion');

    $this->travel(config('lifeos.deletion_cancel_days') + 1)->days();
    $this->artisan('privacy:process-deletions')->assertSuccessful();

    $leftovers = collect(DB::select("SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'owner_id'"))
        ->pluck('table_name')->filter(fn ($t) => DB::table($t)->where('owner_id', $user->id)->exists())->values()->all();
    expect(DB::table('users')->where('id', $user->id)->exists())->toBeFalse()
        ->and($leftovers)->toBe([])
        ->and(Storage::disk('exports')->allFiles("exports/{$user->id}"))->toBe([])
        ->and(DB::table('deletion_ledger')->where('account_id', $user->id)->exists())->toBeTrue()
        ->and(DB::table('users')->where('id', $otherUser->id)->exists())->toBeTrue();
    Notification::assertSentTo(new AnonymousNotifiable, AccountNotice::class, fn ($n) => $n->template() === 'deletion_completed');

    // Simulated restore of a backup taken before the deletion (US-015 AC5).
    DB::table('users')->insert(['id' => $user->id, 'email' => 'restored@example.test', 'password' => 'x', 'display_name' => 'R', 'state' => 'active',
        'time_zone' => 'UTC', 'locale' => 'en', 'currency' => 'USD', 'week_start' => 1, 'units' => 'metric']);
    $this->artisan('privacy:reapply-deletions', ['--since' => now()->subDays(30)->toIso8601String()])->assertSuccessful();
    expect(DB::table('users')->where('id', $user->id)->exists())->toBeFalse();
});

it('lets the member cancel within the window by signing in again', function () {
    $user = member();
    $this->postJson('/api/v1/account/deletion', ['current_password' => UserFactory::PASSWORD, 'confirmation' => 'DELETE'])->assertStatus(202);
    $this->actingAs($user->fresh());
    expectError($this->getJson('/api/v1/dashboard/today'), 403, 'account_pending_deletion');
    $this->deleteJson('/api/v1/account/deletion')->assertNoContent();
    expect($user->fresh()->state)->toBe('active');
    $this->actingAs($user->fresh());
    $this->getJson('/api/v1/dashboard/today')->assertOk();
});

it('finishes an export after a transient failure, and frees the member to export again after a permanent one (Phase 13)', function () {
    Storage::fake('exports');
    $user = member();
    $flaky = new class implements UserDataExporter
    {
        public int $failuresLeft = 1;

        public function section(): string
        {
            return 'flaky';
        }

        public function tables(): array
        {
            return [];
        }

        public function export(string $ownerId): array
        {
            if ($this->failuresLeft-- > 0) {
                throw new RuntimeException('storage blip');
            }

            return ['ok.txt' => 'ok'];
        }
    };
    app()->instance('test.flaky-exporter', $flaky);
    app()->tag(['test.flaky-exporter'], 'lifeos.exporters');
    Queue::fake();
    $id = $this->postJson('/api/v1/exports', ['current_password' => UserFactory::PASSWORD])->assertStatus(202)->json('data.id');
    $job = new BuildExport($user->id, $id);

    // First attempt throws after the row is marked running; the retry must still build the archive.
    expect(fn () => app()->call([$job, 'handle']))->toThrow(RuntimeException::class);
    app()->call([$job, 'handle']);
    expect(DB::table('data_exports')->where('id', $id)->value('status'))->toBe('ready');

    // A permanent failure marks the export failed, so a new export can be requested.
    $flaky->failuresLeft = 99;
    DB::table('data_exports')->where('id', $id)->update(['status' => 'expired']);
    $second = $this->postJson('/api/v1/exports', ['current_password' => UserFactory::PASSWORD])->assertStatus(202)->json('data.id');
    $job = new BuildExport($user->id, $second);
    expect(fn () => app()->call([$job, 'handle']))->toThrow(RuntimeException::class);
    $job->failed(new RuntimeException('gave up'));
    expect(DB::table('data_exports')->where('id', $second)->value('status'))->toBe('failed');
    $this->postJson('/api/v1/exports', ['current_password' => UserFactory::PASSWORD])->assertStatus(202);
});
