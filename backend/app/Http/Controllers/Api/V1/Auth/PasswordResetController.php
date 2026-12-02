<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Actions\RevokeAccess;
use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rules\Password as PasswordRule;

/** FR-CORE-005. The response never reveals whether an account exists. */
final class PasswordResetController extends Controller
{
    public function forgot(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'string', 'email', 'max:254']], ['email.email' => 'Enter a valid email address.']);
        // Result intentionally ignored: sent, unknown user and broker throttle all look the same.
        Password::broker()->sendResetLink(['email' => strtolower($request->string('email'))]);

        return new JsonResponse(['data' => ['status' => 'sent']], 202);
    }

    public function reset(Request $request, RevokeAccess $revoke, SecurityEventRecorder $audit): Response
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:200'],
            'email' => ['required', 'string', 'email', 'max:254'],
            'password' => ['required', 'string', 'confirmed', PasswordRule::defaults()],
        ], ['password.confirmed' => "Passwords don't match."]);

        $status = Password::broker()->reset(
            ['email' => strtolower($data['email']), 'token' => $data['token'], 'password' => $data['password']],
            function (User $user, string $password) use ($revoke, $audit): void {
                $user->forceFill(['password' => $password, 'password_changed_at' => now()])->save();
                $revoke->everything($user);
                $audit->member('password_reset', $user->id);
                $user->notify(new AccountNotice('password_changed'));
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ApiException::field('validation_failed', 'token', 'This reset link is invalid or has expired. Request a new one.');
        }

        return response()->noContent();
    }
}
