<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Finance\FinanceRecords;
use App\Domain\Identity\Actions\RevokeAccess;
use App\Domain\Identity\Events\TimeZoneChanged;
use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Identity\Notifications\ConfirmNewEmail;
use App\Domain\Shared\Concurrency\VersionConflict;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Account\UpdateProfileRequest;
use App\Http\Resources\MeResource;
use App\Http\Support\Reauthenticate;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Laravel\Sanctum\PersonalAccessToken;

/** The signed-in account: profile, preferences, area visibility, password, email (FR-CORE-006, 009–011). */
final class MeController extends Controller
{
    public function show(Request $request): MeResource
    {
        return new MeResource($request->user());
    }

    public function update(UpdateProfileRequest $request): MeResource
    {
        /** @var User $user */
        $user = $request->user();
        $expected = (int) $request->integer('version');
        $changes = $request->safe()->except('version');
        if (isset($changes['currency']) && $changes['currency'] !== $user->currency && FinanceRecords::exist($user->id)) {
            // FR-FIN-007 / EC-10. The database also refuses (ON UPDATE RESTRICT); this gives the reason instead of a 500.
            throw ApiException::field('currency_locked', 'currency', 'Your money records are in '.$user->currency.'. To use another currency, export your data, then delete your money records.');
        }

        $affected = DB::table('users')
            ->where('id', $user->id)
            ->where('version', $expected)
            ->update([...$changes, 'version' => $expected + 1, 'updated_at' => now()]);
        if ($affected === 0) {
            request()->attributes->set('version_conflict_resource', MeResource::class);
            throw new VersionConflict($user->fresh());
        }

        if (array_key_exists('time_zone', $changes) && $changes['time_zone'] !== $user->time_zone) {
            event(new TimeZoneChanged($user->id));
        }

        return new MeResource($user->fresh());
    }

    public function updateModules(Request $request): MeResource
    {
        $modules = ['self_care', 'habits', 'journal', 'money'];
        $data = $request->validate([
            'visible_modules' => ['present', 'array'],
            'visible_modules.*' => ['string', 'in:'.implode(',', $modules)],
        ]);
        $userId = $request->user()->id;
        DB::transaction(function () use ($modules, $data, $userId) {
            foreach ($modules as $module) {
                DB::table('user_module_settings')->upsert(
                    [['owner_id' => $userId, 'module' => $module, 'is_visible' => in_array($module, $data['visible_modules'], true), 'updated_at' => now()]],
                    ['owner_id', 'module'],
                    ['is_visible', 'updated_at'],
                );
            }
        });

        return new MeResource($request->user()->fresh());
    }

    public function updatePassword(Request $request, Reauthenticate $reauth, RevokeAccess $revoke, SecurityEventRecorder $audit): Response
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'code' => ['nullable', 'string'],
            'password' => ['required', 'string', 'confirmed', Password::defaults()],
        ], ['password.confirmed' => "Passwords don't match."]);
        /** @var User $user */
        $user = $request->user();
        // Phase 13: same re-check as other sensitive actions (limited, audited, code when two-step is on).
        $reauth->check($user, $data['current_password'], $data['code'] ?? null);

        $user->forceFill(['password' => $data['password'], 'password_changed_at' => now()])->save();
        $token = $user->currentAccessToken();
        $revoke->allExcept(
            $user,
            $token instanceof PersonalAccessToken ? null : $request->session()->getId(),
            $token instanceof PersonalAccessToken ? $token->id : null,
        );
        $audit->member('password_changed', $user->id);
        $user->notify(new AccountNotice('password_changed'));

        return response()->noContent();
    }

    /** Sends a signed confirmation link to the new address; nothing is stored until it is opened. */
    public function requestEmailChange(Request $request, Reauthenticate $reauth, SecurityEventRecorder $audit): Response
    {
        $data = $request->validate([
            'email' => ['required', 'string', 'email', 'max:254'],
            'current_password' => ['required', 'string'],
            'code' => ['nullable', 'string'],
        ]);
        /** @var User $user */
        $user = $request->user();
        $reauth->check($user, $data['current_password'], $data['code'] ?? null);
        $newEmail = Str::lower($data['email']);

        $taken = DB::table('users')->whereRaw('lower(email) = ?', [$newEmail])->exists();
        if ($taken) {
            // Same response as success (EC-17); the owner of that address gets a notice instead.
            AccountNotice::toAddress($newEmail, 'email_in_use');
        } else {
            $url = URL::temporarySignedRoute('account.email.confirm', now()->addMinutes((int) config('lifeos.verification_link_minutes')), [
                'id' => $user->id,
                'email' => $newEmail,
                'state' => self::emailChangeState($user),
            ]);
            Notification::route('mail', $newEmail)
                ->notify(new ConfirmNewEmail($url));
            AccountNotice::toAddress($user->email, 'email_change_requested');
        }
        $audit->member('email_change_requested', $user->id);

        return response()->noContent(202);
    }

    public function confirmEmailChange(Request $request, string $id, SecurityEventRecorder $audit): RedirectResponse
    {
        $frontend = rtrim((string) config('lifeos.frontend_url'), '/');
        $email = Str::lower((string) $request->query('email'));
        $user = User::query()->find($id);
        // The link is bound to the email and password at request time: a password change or reset, or any other
        // email change, voids it (Phase 13). Disabled accounts and accounts awaiting deletion can't change their email.
        if (! $request->hasValidSignature() || ! $user || in_array($user->state, ['disabled', 'pending_deletion'], true)
            || ! hash_equals(self::emailChangeState($user), (string) $request->query('state'))
            || DB::table('users')->whereRaw('lower(email) = ?', [$email])->exists()) {
            return redirect()->away($frontend.'/settings/profile?email=link-invalid');
        }

        $old = $user->email;
        $user->forceFill(['email' => $email, 'email_verified_at' => now(), 'version' => $user->version + 1])->save();
        AccountNotice::toAddress($old, 'email_changed');
        AccountNotice::toAddress($email, 'email_changed');
        $audit->member('email_changed', $user->id);

        return redirect()->away($frontend.'/settings/profile?email=changed');
    }

    /** Fingerprint of what the email-change link depends on; signed into the URL, so it cannot be forged. */
    private static function emailChangeState(User $user): string
    {
        return substr(sha1(Str::lower($user->email).'|'.($user->password_changed_at?->getTimestamp() ?? 0)), 0, 16);
    }
}
