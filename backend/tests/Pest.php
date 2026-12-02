<?php

use App\Domain\Identity\Models\User;
use App\Domain\Shared\Ownership\OwnerContext;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

pest()->extend(TestCase::class)->use(RefreshDatabase::class)->in('Feature');

/** A verified, active member signed in through the web guard. */
function member(array $attributes = []): User
{
    $user = User::factory()->create($attributes);
    test()->actingAs($user);

    return $user;
}

/** Runs $work with $user as owner (for direct model assertions outside a request). */
function asOwner(User $user, callable $work): mixed
{
    return app(OwnerContext::class)->runAs($user->id, $work);
}

/** Headers that make Sanctum treat the request as coming from the web app (stateful session). */
function spa(): array
{
    return ['Origin' => 'http://localhost:5173', 'Referer' => 'http://localhost:5173/', 'Accept' => 'application/json'];
}

/**
 * Makes the next requests use the session cookie the server just set, like a browser does,
 * and drops the in-memory guard so authentication really comes from that session.
 */
function carrySession(TestResponse $response): void
{
    $name = config('session.cookie');
    $cookie = collect($response->headers->getCookies())->first(fn ($c) => $c->getName() === $name);
    if ($cookie !== null) {
        $plain = CookieValuePrefix::remove(decrypt($cookie->getValue(), false));
        test()->withCredentials()->withCookie($name, $plain);
    }
    app('auth')->forgetGuards();
}

function expectError(TestResponse $response, int $status, string $code): TestResponse
{
    $response->assertStatus($status)->assertJsonPath('error.code', $code);
    expect($response->json('error.message'))->toBeString()->not->toBeEmpty();

    return $response;
}
