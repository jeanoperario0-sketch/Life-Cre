<?php

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

/** Phase 14: operators issue invitations while registration is invite-only (OQ-02). */
it('prints a one-time registration link and stores only its hash', function () {
    config(['lifeos.registration_mode' => 'invite_only', 'lifeos.frontend_url' => 'https://app.lifeos.example']);

    $this->artisan('lifeos:invite', ['email' => 'New.Member@Example.test'])
        ->expectsOutputToContain('https://app.lifeos.example/register?invite=')
        ->assertSuccessful();

    $row = DB::table('invitations')->where('email', 'new.member@example.test')->first();
    expect($row)->not->toBeNull()
        ->and(strlen($row->token_hash))->toBe(64)
        ->and(now()->diffInDays($row->expires_at, true))->toBeGreaterThan(6.9);

    // A second invitation replaces the unused first one.
    $this->artisan('lifeos:invite', ['email' => 'new.member@example.test', '--days' => 2])->assertSuccessful();
    expect(DB::table('invitations')->where('email', 'new.member@example.test')->count())->toBe(1);
});

it('registers with the printed link (Phase 14)', function () {
    config(['lifeos.registration_mode' => 'invite_only', 'lifeos.frontend_url' => 'https://app.lifeos.example']);
    Artisan::call('lifeos:invite', ['email' => 'rin@example.test']);
    preg_match('/invite=([A-Za-z0-9]+)/', Artisan::output(), $m);

    $this->withHeaders(spa())->postJson('/api/v1/auth/register', [
        'display_name' => 'Rin', 'email' => 'rin@example.test', 'password' => 'correct-horse-battery',
        'password_confirmation' => 'correct-horse-battery', 'invitation_token' => $m[1],
        'accepted_terms_version' => config('lifeos.legal.terms_version'),
        'accepted_privacy_version' => config('lifeos.legal.privacy_version'),
    ])->assertCreated();

    expect(DB::table('invitations')->whereNotNull('used_at')->count())->toBe(1);
});

it('refuses existing accounts and bad input (Phase 14)', function () {
    member();
    $existing = DB::table('users')->value('email');

    $this->artisan('lifeos:invite', ['email' => $existing])->assertFailed();
    $this->artisan('lifeos:invite', ['email' => 'not-an-email'])->assertFailed();
    $this->artisan('lifeos:invite', ['email' => 'a@example.test', '--days' => 90])->assertFailed();
    expect(DB::table('invitations')->count())->toBe(0);
});
