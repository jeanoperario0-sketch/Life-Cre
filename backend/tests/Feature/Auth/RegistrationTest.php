<?php

use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\VerifyEmailAddress;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

/** US-001, US-002, US-003 — FR-CORE-001, 002, 018. */
function registration(array $overrides = []): array
{
    return [
        'display_name' => 'Rin',
        'email' => 'rin@example.test',
        'password' => 'correct-horse-battery',
        'password_confirmation' => 'correct-horse-battery',
        'accepted_terms_version' => config('lifeos.legal.terms_version'),
        'accepted_privacy_version' => config('lifeos.legal.privacy_version'),
        'time_zone' => 'Asia/Manila',
        'locale' => 'en-PH',
        ...$overrides,
    ];
}

beforeEach(fn () => Notification::fake());

it('creates a pending account, records consent versions and sends one verification email', function () {
    $response = $this->withHeaders(spa())->postJson('/api/v1/auth/register', registration());

    $response->assertCreated()
        ->assertJsonPath('data.state', 'pending_verification')
        ->assertJsonPath('data.email_verified', false)
        ->assertJsonPath('data.currency', 'PHP')
        ->assertJsonPath('data.time_zone', 'Asia/Manila')
        ->assertJsonPath('data.week_start', 7);
    $user = User::query()->where('email', 'rin@example.test')->firstOrFail();
    Notification::assertSentToTimes($user, VerifyEmailAddress::class, 1);
    expect(DB::table('consents')->where('owner_id', $user->id)->pluck('document_version', 'document')->all())
        ->toBe(['terms' => '2026-12-01', 'privacy' => '2026-12-01']);
});

it('stores only a password hash', function () {
    $this->withHeaders(spa())->postJson('/api/v1/auth/register', registration())->assertCreated();
    $stored = DB::table('users')->where('email', 'rin@example.test')->value('password');
    expect($stored)->not->toBe('correct-horse-battery')
        ->and(password_get_info($stored)['algoName'])->toBeIn(['bcrypt', 'argon2id']);
});

it('rejects a second account for the same email in another letter case', function () {
    User::factory()->create(['email' => 'rin@example.test']);
    expectError($this->postJson('/api/v1/auth/register', registration(['email' => 'RIN@Example.test'])), 422, 'validation_failed')
        ->assertJsonPath('error.fields.email.0', 'This email address cannot be used. Sign in or reset your password instead.');
    expect(User::query()->count())->toBe(1);
});

it('enforces minimum length without composition rules', function (string $password, int $status) {
    $this->withHeaders(spa())->postJson('/api/v1/auth/register', registration(['password' => $password, 'password_confirmation' => $password]))
        ->assertStatus($status);
})->with([
    'too short' => ['short-pass1', 422],
    '64 chars with spaces' => [str_repeat('a b ', 16), 201],
]);

it('requires acceptance of the current legal versions', function () {
    expectError($this->postJson('/api/v1/auth/register', registration(['accepted_terms_version' => '2020-01-01'])), 422, 'validation_failed')
        ->assertJsonPath('error.fields.accepted_terms_version.0', 'Accept the current terms to continue.');
});

describe('invite-only mode (FR-CORE-002)', function () {
    beforeEach(fn () => config(['lifeos.registration_mode' => 'invite_only']));

    function invite(string $email, string $token, array $overrides = []): void
    {
        DB::table('invitations')->insert([
            'id' => (string) Str::uuid7(), 'email' => $email, 'token_hash' => hash('sha256', $token),
            'expires_at' => now()->addDays(7), 'created_at' => now(), ...$overrides,
        ]);
    }

    it('accepts a valid invitation and marks it used', function () {
        invite('rin@example.test', 'inv_good');
        $this->withHeaders(spa())->postJson('/api/v1/auth/register', registration(['invitation_token' => 'inv_good']))->assertCreated();
        expect(DB::table('invitations')->value('used_at'))->not->toBeNull();
    });

    it('rejects missing, expired, used and mismatched invitations', function (?string $token, array $row) {
        invite($row['email'] ?? 'rin@example.test', 'inv_x', array_diff_key($row, ['email' => 1]));
        expectError($this->postJson('/api/v1/auth/register', registration(['invitation_token' => $token])), 422, 'invitation_invalid');
        expect(User::query()->count())->toBe(0);
    })->with([
        'missing' => [null, []],
        'expired' => ['inv_x', ['expires_at' => now()->subMinute()]],
        'used' => ['inv_x', ['used_at' => now()]],
        'other email' => ['inv_x', ['email' => 'teo@example.test']],
    ]);
});

describe('email verification (US-002)', function () {
    it('activates the account through the signed link and redirects to the app', function () {
        $user = User::factory()->unverified()->create();
        $url = (new VerifyEmailAddress)->url($user);

        $this->get($url)->assertRedirect(config('lifeos.frontend_url').'/today?verified=1');
        expect($user->fresh())->state->toBe('active')->email_verified_at->not->toBeNull();
    });

    it('refuses an expired or tampered link', function () {
        $user = User::factory()->unverified()->create();
        $url = (new VerifyEmailAddress)->url($user);
        $this->travel(25)->hours();
        $this->get($url)->assertRedirect(config('lifeos.frontend_url').'/verify-email?status=expired');
        $this->get(str_replace($user->id, (string) Str::uuid7(), $url))->assertRedirect(config('lifeos.frontend_url').'/verify-email?status=expired');
        expect($user->fresh()->state)->toBe('pending_verification');
    });

    it('blocks unverified accounts from member endpoints with email_unverified', function () {
        $this->actingAs(User::factory()->unverified()->create());
        expectError($this->getJson('/api/v1/dashboard/today'), 403, 'email_unverified');
        $this->getJson('/api/v1/me')->assertOk();
    });

    it('deletes unverified accounts after the retention window', function () {
        $old = User::factory()->unverified()->create();
        DB::table('users')->where('id', $old->id)->update(['created_at' => now()->subDays(8)]);
        $fresh = User::factory()->unverified()->create();
        $this->artisan('lifeos:purge')->assertSuccessful();
        expect(User::query()->find($old->id))->toBeNull()->and(User::query()->find($fresh->id))->not->toBeNull();
    });
});
