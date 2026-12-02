<?php

use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\HealthController;
use App\Http\ErrorEnvelope;
use App\Http\Middleware\AddResponseMeta;
use App\Http\Middleware\AssignRequestId;
use App\Http\Middleware\EnsureAccountUsable;
use App\Http\Middleware\Idempotency;
use App\Http\Middleware\SecurityHeaders;
use App\Http\Middleware\SetOwnerContext;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        // Readiness (ADR-0024): outside the web and api groups, so no session row or cookie per probe.
        then: fn () => Route::get('/health/ready', HealthController::class)->name('health.ready'),
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Sanctum SPA cookie auth for same-origin web; bearer tokens for native (ADR-0003).
        $middleware->statefulApi();
        // Phase 13: behind the TLS proxy, trust only its addresses so rate limits see client IPs and HTTPS is detected.
        $middleware->trustProxies(at: array_values(array_filter(array_map('trim', explode(',', (string) env('TRUSTED_PROXIES', ''))))));
        $middleware->prepend(AssignRequestId::class);
        $middleware->append(SecurityHeaders::class);
        $middleware->appendToGroup('api', AddResponseMeta::class);
        $middleware->throttleApi('api');
        $middleware->alias([
            'owner' => SetOwnerContext::class,
            'account.usable' => EnsureAccountUsable::class,
            'idempotent' => Idempotency::class,
        ]);
        // The web app is a separate SPA; nothing redirects to a login page.
        $middleware->redirectGuestsTo(fn () => null);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontReport([ApiException::class]);

        // Query errors can carry bound values (member content). Report only the SQLSTATE (NFR-PRV-003).
        $exceptions->report(function (QueryException $e) {
            Log::error('Database query failed', ['sql_state' => $e->getCode(), 'connection' => $e->getConnectionName()]);

            return false;
        });

        $exceptions->render(function (Throwable $e, Request $request) {
            if ($request->is('api/*') || $request->is('sanctum/*') || $request->expectsJson()) {
                return ErrorEnvelope::render($e, $request);
            }

            return null;
        });
    })->create();
