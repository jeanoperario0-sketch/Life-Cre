<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Domain\Identity\Models\User;
use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * FR-CORE-001 / US-002. The emailed link opens this route directly (same origin as the web app).
 * Signed + expiring URL; no stored token.
 */
final class EmailVerificationController extends Controller
{
    public function send(Request $request): Response
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->email_verified_at === null) {
            $user->sendEmailVerificationNotification();
        }

        return response()->noContent(202);
    }

    public function verify(Request $request, string $id, string $hash): RedirectResponse
    {
        $frontend = rtrim((string) config('lifeos.frontend_url'), '/');
        if (! $request->hasValidSignature()) {
            return redirect()->away($frontend.'/verify-email?status=expired');
        }

        $user = User::query()->find($id);
        if (! $user || ! hash_equals(sha1($user->email), $hash)) {
            return redirect()->away($frontend.'/verify-email?status=expired');
        }

        $user->markEmailAsVerified();

        return redirect()->away($frontend.'/today?verified=1');
    }
}
