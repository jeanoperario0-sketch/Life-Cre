<?php

use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Identity\Notifications\ConfirmNewEmail;
use Database\Factories\UserFactory;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;

/** US-010, US-011, US-012, US-112 — FR-CORE-009, 010, 011, FR-NOT-003. */
it('updates profile and preferences with optimistic concurrency', function () {
    member();
    $this->patchJson('/api/v1/me', ['version' => 1, 'time_zone' => 'Europe/London', 'theme' => 'dark', 'units' => 'imperial', 'week_start' => 7])
        ->assertOk()->assertJsonPath('data.time_zone', 'Europe/London')->assertJsonPath('data.theme', 'dark')->assertJsonPath('data.version', 2);
    expectError($this->patchJson('/api/v1/me', ['version' => 1, 'theme' => 'light']), 409, 'version_conflict')
        ->assertJsonPath('error.current.theme', 'dark');
});

it('validates time zone, locale and currency', function (array $body, string $field) {
    member();
    expectError($this->patchJson('/api/v1/me', ['version' => 1, ...$body]), 422, 'validation_failed')->assertJsonStructure(['error' => ['fields' => [$field]]]);
})->with([
    [['time_zone' => 'Mars/Olympus'], 'time_zone'],
    [['locale' => 'english'], 'locale'],
    [['currency' => 'ZZZ'], 'currency'],
    [['week_start' => 8], 'week_start'],
]);

it('keeps past local dates when the time zone changes (EC-01)', function () {
    member();
    $before = $this->postJson('/api/v1/water-entries', ['amount_ml' => 250])->json('data.local_date');
    $this->patchJson('/api/v1/me', ['version' => 1, 'time_zone' => 'America/New_York'])->assertOk();
    expect($this->getJson('/api/v1/water-entries')->json('data.0.local_date'))->toBe($before);
});

it('changes email only through a signed link and notifies both addresses', function () {
    Notification::fake();
    $user = member();
    $this->postJson('/api/v1/me/email', ['email' => 'new@example.test', 'current_password' => UserFactory::PASSWORD])->assertStatus(202);
    expect($user->fresh()->email)->not->toBe('new@example.test');

    $url = null;
    Notification::assertSentTo(new AnonymousNotifiable, ConfirmNewEmail::class, function ($n) use (&$url) {
        $url = $n->url();

        return true;
    });
    $this->get($url)->assertRedirect(config('lifeos.frontend_url').'/settings/profile?email=changed');
    expect($user->fresh()->email)->toBe('new@example.test');
});

it('answers an email change to a taken address the same way and changes nothing (EC-17)', function () {
    Notification::fake();
    User::factory()->create(['email' => 'taken@example.test']);
    $user = member();
    $this->postJson('/api/v1/me/email', ['email' => 'taken@example.test', 'current_password' => UserFactory::PASSWORD])->assertStatus(202);
    Notification::assertNotSentTo(new AnonymousNotifiable, ConfirmNewEmail::class);
    Notification::assertSentTo(new AnonymousNotifiable, AccountNotice::class, fn ($n) => $n->template() === 'email_in_use');
    expect($user->fresh()->email)->not->toBe('taken@example.test');
});

it('keeps security and export emails on and stores quiet hours across midnight', function () {
    member();
    $matrix = $this->getJson('/api/v1/me/notification-preferences')->assertOk()->json('data');
    expect(collect($matrix)->firstWhere(fn ($r) => $r['category'] === 'account_security' && $r['channel'] === 'email'))
        ->toMatchArray(['enabled' => true, 'locked' => true]);
    expect(collect($matrix)->firstWhere(fn ($r) => $r['category'] === 'weekly_summary' && $r['channel'] === 'email')['enabled'])->toBeFalse();

    expectError($this->putJson('/api/v1/me/notification-preferences', ['preferences' => [['category' => 'account_security', 'channel' => 'email', 'enabled' => false]]]), 422, 'validation_failed')
        ->assertJsonPath('error.fields', fn ($f) => str_contains(json_encode($f), "Security emails can't be turned off."));
    $this->putJson('/api/v1/me/notification-preferences', ['preferences' => [['category' => 'habit_reminder', 'channel' => 'in_app', 'enabled' => false]]])->assertOk();

    $this->putJson('/api/v1/me/quiet-hours', ['version' => 0, 'start' => '22:00', 'end' => '07:00'])->assertOk()
        ->assertJsonPath('data', ['start' => '22:00', 'end' => '07:00', 'version' => 1]);
    expectError($this->putJson('/api/v1/me/quiet-hours', ['version' => 0, 'start' => '21:00', 'end' => '07:00']), 409, 'version_conflict');
    expectError($this->putJson('/api/v1/me/quiet-hours', ['version' => 1, 'start' => '07:00', 'end' => '07:00']), 422, 'validation_failed');
});

it('cancels a pending email-change link after a password change, a later email change, or once used (Phase 13)', function () {
    Notification::fake();
    $user = member();
    $links = function () {
        $urls = [];
        Notification::assertSentTo(new AnonymousNotifiable, ConfirmNewEmail::class, function ($n) use (&$urls) {
            $urls[] = $n->url();

            return true;
        });

        return $urls;
    };
    $invalid = config('lifeos.frontend_url').'/settings/profile?email=link-invalid';

    // A password change (the warning email tells the owner to do this) voids the pending link.
    $this->postJson('/api/v1/me/email', ['email' => 'attacker@example.test', 'current_password' => UserFactory::PASSWORD])->assertStatus(202);
    $first = $links()[0];
    $user->forceFill(['password_changed_at' => now()->addSecond()])->save();
    $this->get($first)->assertRedirect($invalid);
    expect($user->fresh()->email)->not->toBe('attacker@example.test');

    // After a successful change, an older link for another address no longer works, and a used link can't be replayed.
    $this->postJson('/api/v1/me/email', ['email' => 'b@example.test', 'current_password' => UserFactory::PASSWORD])->assertStatus(202);
    $this->postJson('/api/v1/me/email', ['email' => 'c@example.test', 'current_password' => UserFactory::PASSWORD])->assertStatus(202);
    [, $toB, $toC] = $links();
    $this->get($toC)->assertRedirect(config('lifeos.frontend_url').'/settings/profile?email=changed');
    $this->get($toB)->assertRedirect($invalid);
    $this->get($toC)->assertRedirect($invalid);
    expect($user->fresh()->email)->toBe('c@example.test');
});
