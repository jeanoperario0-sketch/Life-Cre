<?php

namespace App\Http\Middleware;

use App\Domain\Shared\Ownership\OwnerContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Binds the authenticated account as owner for this request, then clears it (ADR-0004). */
final class SetOwnerContext
{
    public function __construct(private readonly OwnerContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user === null) {
            return $next($request);
        }
        $this->context->set($user->id);
        try {
            return $next($request);
        } finally {
            $this->context->clear();
        }
    }
}
