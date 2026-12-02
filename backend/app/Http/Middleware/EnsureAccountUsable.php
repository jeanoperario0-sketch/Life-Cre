<?php

namespace App\Http\Middleware;

use App\Domain\Shared\Errors\ApiException;
use Closure;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Account state gate on every protected request (ACC-004).
 * Unverified → 403 email_unverified (US-002 AC3).
 * Pending deletion → 403 account_pending_deletion (only /me and cancelling are allowed).
 * Disabled → 401 (treated as signed out).
 */
final class EnsureAccountUsable
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user === null) {
            return $next($request);
        }
        if ($user->state === 'disabled') {
            throw new AuthenticationException;
        }
        if ($user->email_verified_at === null) {
            throw new ApiException('email_unverified', 'Verify your email address to continue.', 403);
        }
        if ($user->state === 'pending_deletion') {
            throw new ApiException(
                'account_pending_deletion',
                'This account is scheduled for deletion. Cancel the deletion to keep using it.',
                403,
            );
        }

        return $next($request);
    }
}
