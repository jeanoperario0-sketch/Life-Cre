<?php

namespace App\Providers;

use App\Domain\Identity\Models\User;
use App\Domain\Identity\Sessions\HashedDatabaseSessionHandler;
use App\Domain\Shared\Ownership\OwnerContext;
use App\Support\ProductionConfig;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Session;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(OwnerContext::class);
    }

    public function boot(): void
    {
        // Staging runs the production images and must hold the same line (Phase 14, ADR-0024).
        if ($this->app->environment(['production', 'staging']) && ($problems = ProductionConfig::problems()) !== []) {
            throw new \RuntimeException('Unsafe production configuration: '.implode(' ', $problems));
        }

        // Stable morph alias; the DB constrains personal_access_tokens.tokenable_type to 'user' (ERD §5.2).
        Relation::enforceMorphMap(['user' => User::class]);

        // ADR-0017: session ids stored hashed.
        Session::extend('hashed-database', function ($app) {
            $config = $app['config']['session'];

            return new HashedDatabaseSessionHandler(
                $app['db']->connection($config['connection'] ?? null),
                $config['table'],
                $config['lifetime'],
                $app,
            );
        });

        // NFR-SEC-003: length only, no composition rules; breached check when enabled.
        Password::defaults(function () {
            $rule = Password::min((int) config('lifeos.password_min_length'))->max(128);

            return config('lifeos.breached_password_check') ? $rule->uncompromised() : $rule;
        });

        $this->rateLimits();
    }

    /** NFR-SEC-004 limits. Keys are hashed so raw emails never sit in the cache. */
    private function rateLimits(): void
    {
        $emailKey = fn (Request $r) => hash('sha256', Str::lower((string) $r->input('email')).'|'.$r->ip());

        RateLimiter::for('login', fn (Request $r) => Limit::perMinute((int) config('lifeos.login_attempts_per_minute'))->by($emailKey($r)));
        RateLimiter::for('two-factor', fn (Request $r) => Limit::perMinute(5)->by(hash('sha256', $r->session()?->getId() ?? $r->ip())));
        RateLimiter::for('password-reset', fn (Request $r) => [
            Limit::perHour(3)->by('email:'.$emailKey($r)),
            Limit::perHour(20)->by('ip:'.$r->ip()),
        ]);
        RateLimiter::for('register', fn (Request $r) => Limit::perHour(10)->by($r->ip()));
        RateLimiter::for('verification', fn (Request $r) => Limit::perMinute(6)->by($r->user()?->id ?: $r->ip()));
        // Phase 09: decrypt-and-match search is CPU-heavy; uploads are large.
        RateLimiter::for('journal-search', fn (Request $r) => Limit::perMinute(30)->by($r->user()?->id ?: $r->ip()));
        RateLimiter::for('uploads', fn (Request $r) => Limit::perMinute(20)->by($r->user()?->id ?: $r->ip()));
        RateLimiter::for('api', fn (Request $r) => Limit::perMinute((int) config('lifeos.api_requests_per_minute'))->by($r->user()?->id ?: $r->ip()));
    }
}
