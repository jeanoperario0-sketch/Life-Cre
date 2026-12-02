<?php

namespace App\Http\Controllers\Api\V1\Privacy;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Actions\RevokeAccess;
use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Support\Reauthenticate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * FR-CORE-014 / US-015. Request → pending_deletion, everything signed out.
 * Cancel within lifeos.deletion_cancel_days (P-17, OQ-12 proposal) by signing in again.
 */
final class AccountDeletionController extends Controller
{
    public function store(Request $request, Reauthenticate $reauth, RevokeAccess $revoke, SecurityEventRecorder $audit): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'code' => ['nullable', 'string'],
            'confirmation' => ['required', 'string', 'in:DELETE'],
        ], ['confirmation.in' => 'Type DELETE to confirm.']);
        /** @var User $user */
        $user = $request->user();
        $reauth->check($user, $data['current_password'], $data['code'] ?? null);

        $cancelUntil = now()->addDays((int) config('lifeos.deletion_cancel_days'));
        DB::transaction(function () use ($user, $cancelUntil) {
            DB::table('account_deletions')->insert([
                'id' => (string) Str::uuid7(),
                'owner_id' => $user->id,
                'requested_at' => now(),
                'cancel_until' => $cancelUntil,
            ]);
            DB::table('users')->where('id', $user->id)->update(['state' => 'pending_deletion', 'version' => DB::raw('version + 1')]);
            DB::table('data_exports')->where('owner_id', $user->id)->whereIn('status', ['queued', 'running'])->update(['status' => 'cancelled']);
        });
        $revoke->everything($user);
        if ($request->hasSession()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
        }
        $audit->member('deletion_requested', $user->id);
        $user->notify(new AccountNotice('deletion_requested'));

        return new JsonResponse(['data' => ['cancel_until' => $cancelUntil->toIso8601ZuluString()]], 202);
    }

    public function cancel(Request $request, SecurityEventRecorder $audit): Response
    {
        /** @var User $user */
        $user = $request->user();
        $updated = DB::transaction(function () use ($user) {
            $n = DB::table('account_deletions')
                ->where('owner_id', $user->id)
                ->where('status', 'pending')
                ->where('cancel_until', '>', now())
                ->update(['status' => 'cancelled']);
            if ($n > 0) {
                DB::table('users')->where('id', $user->id)->update(['state' => 'active', 'version' => DB::raw('version + 1')]);
            }

            return $n;
        });
        if ($updated === 0) {
            throw new ApiException('deletion_not_cancellable', 'There is no deletion you can cancel.', 409);
        }
        $audit->member('deletion_cancelled', $user->id);

        return response()->noContent();
    }
}
