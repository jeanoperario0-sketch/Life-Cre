<?php

namespace App\Domain\Identity\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\Shared\Errors\ApiException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * FR-CORE-001, 002, 018: create an account in `pending_verification`,
 * record accepted legal versions, consume the invitation in invite-only mode.
 */
final class RegisterAccount
{
    /**
     * @param  array{display_name: string, email: string, password: string, invitation_token?: string|null,
     *               accepted_terms_version: string, accepted_privacy_version: string,
     *               time_zone?: string|null, locale?: string|null}  $input
     */
    public function __invoke(array $input): User
    {
        return DB::transaction(function () use ($input): User {
            $invitationId = null;
            if (config('lifeos.registration_mode') === 'invite_only') {
                $invitationId = $this->validInvitation($input['email'], $input['invitation_token'] ?? null);
            }

            if (DB::table('users')->whereRaw('lower(email) = lower(?)', [$input['email']])->exists()) {
                throw ApiException::field('validation_failed', 'email', 'This email address cannot be used. Sign in or reset your password instead.');
            }

            $user = new User;
            $user->forceFill([
                ...AccountDefaults::from($input['locale'] ?? null, $input['time_zone'] ?? null),
                'email' => Str::lower($input['email']),
                'display_name' => trim($input['display_name']),
                'password' => $input['password'],
                'state' => 'pending_verification',
                'theme' => 'system',
            ])->save();

            $now = now();
            foreach (['terms' => $input['accepted_terms_version'], 'privacy' => $input['accepted_privacy_version']] as $doc => $version) {
                DB::table('consents')->insert([
                    'id' => (string) Str::uuid7(),
                    'owner_id' => $user->id,
                    'document' => $doc,
                    'document_version' => $version,
                    'accepted_at' => $now,
                ]);
            }

            if ($invitationId) {
                DB::table('invitations')->where('id', $invitationId)->update(['used_at' => $now, 'used_by' => $user->id]);
            }

            return $user;
        });
    }

    private function validInvitation(string $email, ?string $token): string
    {
        $invalid = new ApiException('invitation_invalid', 'This invitation is not valid. Ask for a new invitation.', 422);
        if (! $token) {
            throw $invalid;
        }
        $row = DB::table('invitations')
            ->where('token_hash', hash('sha256', $token))
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->lockForUpdate()
            ->first();
        if (! $row || Str::lower($row->email) !== Str::lower($email)) {
            throw $invalid;
        }

        return $row->id;
    }
}
