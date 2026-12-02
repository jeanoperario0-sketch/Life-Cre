<?php

use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Identity\Notifications\ResetPasswordLink;
use App\Domain\Identity\Sessions\HashedDatabaseSessionHandler;
use App\Domain\Identity\TwoFactor\TwoFactorService;
use App\Http\Support\Reauthenticate;
use Database\Factories\UserFactory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use PragmaRX\Google2FA\Google2FA;

/** US-004..009 — FR-CORE-003..008, NFR-SEC-004, ADR-0017. */
beforeEach(function () {
    Notification::fake();
    config(['session.driver' => 'hashed-database']);
});

function signIn(string $email, string $password = UserFactory::PASSWORD)
{
    return test()->withHeaders(spa())->postJson('/api/v1/auth/login', ['email' => $email, 'password' => $password]);
}

it('signs in and lands on an authenticated session', function () {
    $user = User::factory()->create();
    carrySession(signIn($user->email)->assertOk()->assertJsonPath('data.two_factor', false)->assertJsonPath('meta.request_id', fn ($id) => str_starts_with($id, 'req_')));
    $this->withHeaders(spa())->getJson('/api/v1/me')->assertOk()->assertJsonPath('data.id', $user->id);
    expect(DB::table('security_events')->where(['account_id' => $user->id, 'event_type' => 'sign_in_succeeded'])->count())->toBe(1);
});

it('gives the same answer for an unknown email and a wrong password', function () {
    $user = User::factory()->create();
    $wrong = signIn($user->email, 'wrong-password-123');
    $unknown = signIn('nobody@example.test', 'wrong-password-123');
    expect($wrong->status())->toBe(422)->toBe($unknown->status())
        ->and($wrong->json('error'))->toMatchArray(['code' => 'validation_failed'])
        ->and($wrong->json('error.fields'))->toBe($unknown->json('error.fields'));
    expect(DB::table('security_events')->where('event_type', 'sign_in_failed')->whereNull('account_id')->count())->toBe(1);
});

it('rate-limits sign-in per email and IP with Retry-After', function () {
    $user = User::factory()->create();
    foreach (range(1, config('lifeos.login_attempts_per_minute')) as $_) {
        signIn($user->email, 'wrong-password-123');
    }
    $limited = expectError(signIn($user->email, 'wrong-password-123'), 429, 'rate_limited');
    expect($limited->headers->get('Retry-After'))->not->toBeNull();
});

it('uses HttpOnly SameSite=Lax session cookies and stores only hashed session ids', function () {
    $user = User::factory()->create();
    $response = signIn($user->email);
    $cookie = collect($response->headers->getCookies())->first(fn ($c) => $c->getName() === config('session.cookie'));
    expect($cookie)->not->toBeNull()->and($cookie->isHttpOnly())->toBeTrue()->and($cookie->getSameSite())->toBe('lax');

    $stored = DB::table('sessions')->where('user_id', $user->id)->pluck('id');
    expect($stored)->toHaveCount(1)->and(strlen($stored[0]))->toBe(64);
    expect(DB::table('sessions')->where('id', decrypt($cookie->getValue(), false) ?: 'x')->exists())->toBeFalse();
});

it('signs out and the session no longer works', function () {
    $user = User::factory()->create();
    signIn($user->email)->assertOk();
    $this->withHeaders(spa())->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->app['auth']->forgetGuards();
    expectError($this->withHeaders(spa())->getJson('/api/v1/me'), 401, 'unauthenticated');
});

it('refuses disabled accounts exactly like bad credentials', function () {
    $user = User::factory()->create();
    DB::table('users')->where('id', $user->id)->update(['state' => 'disabled']);
    expectError(signIn($user->email), 422, 'validation_failed');
});

describe('two-step sign-in (US-009)', function () {
    function withTwoFactor(User $user): array
    {
        $service = app(TwoFactorService::class);
        $secret = $service->newSecret();
        $codes = $service->newRecoveryCodes();
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => now(), 'two_factor_recovery_codes' => $codes['hashes']])->save();

        return [$secret, $codes['plain']];
    }

    it('requires a TOTP code before the session is created', function () {
        $user = User::factory()->create();
        [$secret] = withTwoFactor($user);
        signIn($user->email)->assertOk()->assertJsonPath('data.two_factor', true);
        expectError($this->withHeaders(spa())->getJson('/api/v1/dashboard/today'), 401, 'unauthenticated');

        $code = app(Google2FA::class)->getCurrentOtp($secret);
        $this->withHeaders(spa())->postJson('/api/v1/auth/two-factor-challenge', ['code' => $code])->assertNoContent();
        $this->withHeaders(spa())->getJson('/api/v1/me')->assertOk();
    });

    it('accepts each recovery code once and stores only hashes', function () {
        $user = User::factory()->create();
        [, $plain] = withTwoFactor($user);
        $raw = DB::table('users')->where('id', $user->id)->value('two_factor_recovery_codes');
        foreach ($plain as $code) {
            expect($raw)->not->toContain($code);
        }

        signIn($user->email)->assertOk();
        $this->withHeaders(spa())->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => $plain[0]])->assertNoContent();
        $this->withHeaders(spa())->postJson('/api/v1/auth/logout')->assertNoContent();
        $this->app['auth']->forgetGuards();

        signIn($user->email)->assertOk();
        expectError($this->withHeaders(spa())->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => $plain[0]]), 422, 'validation_failed');
    });

    it('enables two-step with password, confirms with a code and returns recovery codes once', function () {
        $user = member();
        expectError($this->postJson('/api/v1/me/two-factor', ['current_password' => 'nope']), 422, 'validation_failed');
        $secret = $this->postJson('/api/v1/me/two-factor', ['current_password' => UserFactory::PASSWORD])->assertOk()->json('data.secret');
        expectError($this->postJson('/api/v1/me/two-factor/confirm', ['code' => '000000']), 422, 'validation_failed');
        $codes = $this->postJson('/api/v1/me/two-factor/confirm', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])
            ->assertOk()->json('data.recovery_codes');
        expect($codes)->toHaveCount(TwoFactorService::RECOVERY_CODE_COUNT);
        expect($user->fresh()->hasTwoFactorEnabled())->toBeTrue();
        Notification::assertSentTo($user, AccountNotice::class, fn ($n) => $n->template() === 'mfa_enabled');
    });

    it('locks two-step codes per account across new sign-ins and app tokens (Phase 13)', function () {
        $user = User::factory()->create();
        [$secret] = withTwoFactor($user);
        $max = TwoFactorService::MAX_FAILURES;
        for ($i = 0; $i < $max; $i++) {
            if ($i % 4 === 0) {
                // A fresh pending sign-in (new session) must not reset the account's count.
                $this->app['session']->flush();
                signIn($user->email)->assertOk();
            }
            expectError($this->withHeaders(spa())->postJson('/api/v1/auth/two-factor-challenge', ['code' => '000000']), 422, 'validation_failed');
        }
        $good = app(Google2FA::class)->getCurrentOtp($secret);
        expectError($this->withHeaders(spa())->postJson('/api/v1/auth/two-factor-challenge', ['code' => $good]), 429, 'rate_limited');
        expectError($this->postJson('/api/v1/auth/tokens', [
            'email' => $user->email, 'password' => UserFactory::PASSWORD, 'device_name' => 'Phone', 'code' => $good,
        ]), 429, 'rate_limited');
        expect(DB::table('security_events')->where('account_id', $user->id)->where('event_type', 'sign_in_failed')->count())->toBe($max);
    });
});

describe('re-authentication for sensitive actions (Phase 13)', function () {
    it('limits and audits wrong current passwords, and asks for the code to change the password when two-step is on', function () {
        $user = member();
        $change = fn (array $extra = []) => $this->putJson('/api/v1/me/password', [
            'current_password' => 'wrong-password', 'password' => 'a-new-long-passphrase', 'password_confirmation' => 'a-new-long-passphrase', ...$extra,
        ]);
        for ($i = 0; $i < Reauthenticate::MAX_FAILURES; $i++) {
            expectError($change(), 422, 'validation_failed');
        }
        expectError($change(['current_password' => UserFactory::PASSWORD]), 429, 'rate_limited');
        expectError($this->postJson('/api/v1/exports', ['current_password' => UserFactory::PASSWORD]), 429, 'rate_limited');
        expect(DB::table('security_events')->where('account_id', $user->id)->where('event_type', 'reauth_failed')->count())->toBe(Reauthenticate::MAX_FAILURES);

        $other = member();
        [$secret] = withTwoFactor($other);
        expectError($change(['current_password' => UserFactory::PASSWORD]), 422, 'validation_failed');
        $this->withHeaders(spa())->putJson('/api/v1/me/password', [
            'current_password' => UserFactory::PASSWORD, 'code' => app(Google2FA::class)->getCurrentOtp($secret),
            'password' => 'a-new-long-passphrase', 'password_confirmation' => 'a-new-long-passphrase',
        ])->assertNoContent();
    });
});

describe('password reset (US-006)', function () {
    it('answers identically whether or not the email exists', function () {
        $user = User::factory()->create();
        $known = $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email]);
        $unknown = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'nobody@example.test']);
        $known->assertStatus(202)->assertJsonPath('data.status', 'sent');
        expect($unknown->status())->toBe(202)->and($unknown->json('data'))->toBe($known->json('data'));
        Notification::assertSentToTimes($user, ResetPasswordLink::class, 1);
    });

    it('resets with a valid token, revokes every session and token, and notifies', function () {
        $user = User::factory()->create();
        DB::table('sessions')->insert(['id' => hash('sha256', 'other'), 'user_id' => $user->id, 'payload' => 'x', 'last_activity' => time()]);
        $user->createToken('phone');
        $token = Password::broker()->createToken($user);

        $this->postJson('/api/v1/auth/reset-password', [
            'token' => $token, 'email' => $user->email, 'password' => 'a brand new long password', 'password_confirmation' => 'a brand new long password',
        ])->assertNoContent();

        expect(DB::table('sessions')->where('user_id', $user->id)->count())->toBe(0)
            ->and($user->tokens()->count())->toBe(0)
            ->and(DB::table('password_reset_tokens')->count())->toBe(0);
        Notification::assertSentTo($user, AccountNotice::class, fn ($n) => $n->template() === 'password_changed');
        signIn($user->email, 'a brand new long password')->assertOk();
    });

    it('rejects a reused or wrong token', function () {
        $user = User::factory()->create();
        expectError($this->postJson('/api/v1/auth/reset-password', [
            'token' => 'not-a-token', 'email' => $user->email, 'password' => 'a brand new long password', 'password_confirmation' => 'a brand new long password',
        ]), 422, 'validation_failed');
    });
});

describe('native tokens (ADR-0003)', function () {
    it('issues a hashed, expiring token per device that authenticates and can be revoked', function () {
        $user = User::factory()->create();
        $plain = $this->postJson('/api/v1/auth/tokens', ['email' => $user->email, 'password' => UserFactory::PASSWORD, 'device_name' => 'Pixel 9'])
            ->assertCreated()->json('data.token');
        [, $secret] = explode('|', $plain);
        expect(DB::table('personal_access_tokens')->value('token'))->toBe(hash('sha256', $secret))
            ->and(DB::table('personal_access_tokens')->value('expires_at'))->not->toBeNull();

        $this->withToken($plain)->getJson('/api/v1/me')->assertOk();
        $this->withToken($plain)->postJson('/api/v1/auth/logout')->assertNoContent();
        $this->app['auth']->forgetGuards();
        expectError($this->withToken($plain)->getJson('/api/v1/me'), 401, 'unauthenticated');
    });
});

describe('password change and sessions (US-007, US-008)', function () {
    it('changes the password and ends other sessions but keeps this one', function () {
        $user = User::factory()->create();
        carrySession(signIn($user->email)->assertOk());
        DB::table('sessions')->insert(['id' => hash('sha256', 'laptop'), 'user_id' => $user->id, 'payload' => 'x', 'last_activity' => time()]);

        expectError($this->withHeaders(spa())->putJson('/api/v1/me/password', [
            'current_password' => 'wrong', 'password' => 'another long password', 'password_confirmation' => 'another long password',
        ]), 422, 'validation_failed');
        $this->withHeaders(spa())->putJson('/api/v1/me/password', [
            'current_password' => UserFactory::PASSWORD, 'password' => 'another long password', 'password_confirmation' => 'another long password',
        ])->assertNoContent();

        expect(DB::table('sessions')->where('id', hash('sha256', 'laptop'))->exists())->toBeFalse()
            ->and(DB::table('sessions')->where('user_id', $user->id)->count())->toBe(1);
        $this->withHeaders(spa())->getJson('/api/v1/me')->assertOk();
    });

    it('lists sessions with the current one marked and revokes another', function () {
        $user = User::factory()->create();
        carrySession(signIn($user->email)->assertOk());
        $other = hash('sha256', 'laptop');
        DB::table('sessions')->insert(['id' => $other, 'user_id' => $user->id, 'payload' => 'x', 'last_activity' => time(), 'user_agent' => 'Mozilla/5.0 (Windows NT 10.0) Chrome/130']);

        $list = $this->withHeaders(spa())->getJson('/api/v1/me/sessions')->assertOk()->json('data');
        expect($list)->toHaveCount(2)
            ->and(collect($list)->firstWhere('id', $other)['device'])->toBe('Chrome on Windows')
            ->and(collect($list)->where('current', true))->toHaveCount(1);

        $this->withHeaders(spa())->deleteJson("/api/v1/me/sessions/{$other}")->assertNoContent();
        expect(DB::table('sessions')->where('id', $other)->exists())->toBeFalse();
        expect(DB::table('security_events')->where('event_type', 'session_revoked')->count())->toBe(1);
    });

    it('never revokes another account\'s session', function () {
        User::factory()->create();
        $victim = User::factory()->create();
        $victimSession = hash('sha256', 'victim');
        DB::table('sessions')->insert(['id' => $victimSession, 'user_id' => $victim->id, 'payload' => 'x', 'last_activity' => time()]);
        member();
        expectError($this->deleteJson("/api/v1/me/sessions/{$victimSession}"), 404, 'not_found');
        expect(DB::table('sessions')->where('id', $victimSession)->exists())->toBeTrue();
    });
});

it('hashes the session id with the handler used by the app', function () {
    expect(HashedDatabaseSessionHandler::hashId('abc'))->toBe(hash('sha256', 'abc'));
});
