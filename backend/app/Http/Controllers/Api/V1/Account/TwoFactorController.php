<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Identity\TwoFactor\TwoFactorService;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Support\Reauthenticate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** FR-CORE-008 / US-009. Recovery codes are returned exactly once and stored hashed (ADR-0017). */
final class TwoFactorController extends Controller
{
    public function __construct(
        private readonly TwoFactorService $twoFactor,
        private readonly Reauthenticate $reauth,
        private readonly SecurityEventRecorder $audit,
    ) {}

    public function enable(Request $request): JsonResponse
    {
        $data = $request->validate(['current_password' => ['required', 'string']]);
        /** @var User $user */
        $user = $request->user();
        if ($user->hasTwoFactorEnabled()) {
            throw new ApiException('two_factor_already_enabled', 'Two-step sign-in is already on.', 409);
        }
        $this->reauth->check($user, $data['current_password'], null);

        $secret = $this->twoFactor->newSecret();
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => null, 'two_factor_recovery_codes' => null])->save();

        return new JsonResponse(['data' => [
            'secret' => $secret,
            'otpauth_url' => $this->twoFactor->otpauthUrl($user, $secret),
        ]]);
    }

    public function confirm(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:10']]);
        /** @var User $user */
        $user = $request->user();
        if ($user->two_factor_secret === null || $user->hasTwoFactorEnabled()) {
            throw new ApiException('two_factor_not_pending', 'Start two-step setup first.', 409);
        }
        if (! $this->twoFactor->verifyCode($user->two_factor_secret, $data['code'])) {
            throw ApiException::field('validation_failed', 'code', "That code didn't work. Check the time on your phone and try again.");
        }

        $codes = $this->twoFactor->newRecoveryCodes();
        $user->forceFill(['two_factor_confirmed_at' => now(), 'two_factor_recovery_codes' => $codes['hashes']])->save();
        $this->audit->member('mfa_enabled', $user->id);
        $user->notify(new AccountNotice('mfa_enabled'));

        return new JsonResponse(['data' => ['recovery_codes' => $codes['plain']]]);
    }

    public function disable(Request $request): Response
    {
        $data = $request->validate(['current_password' => ['required', 'string'], 'code' => ['nullable', 'string']]);
        /** @var User $user */
        $user = $request->user();
        $this->reauth->check($user, $data['current_password'], $data['code'] ?? null);

        $user->forceFill(['two_factor_secret' => null, 'two_factor_confirmed_at' => null, 'two_factor_recovery_codes' => null])->save();
        $this->audit->member('mfa_disabled', $user->id);
        $user->notify(new AccountNotice('mfa_disabled'));

        return response()->noContent();
    }
}
