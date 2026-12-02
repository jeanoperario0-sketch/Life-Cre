<?php

namespace App\Domain\Identity\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\Identity\Sessions\HashedDatabaseSessionHandler;
use Illuminate\Support\Facades\DB;

/**
 * Ends sessions and native tokens (FR-CORE-005, 006, 007, 014).
 * Session rows store hashed ids, so callers pass the raw current id to keep it.
 */
final class RevokeAccess
{
    public function allExcept(User $user, ?string $keepSessionId, ?int $keepTokenId): void
    {
        DB::table('sessions')
            ->where('user_id', $user->id)
            ->when($keepSessionId, fn ($q) => $q->where('id', '!=', HashedDatabaseSessionHandler::hashId($keepSessionId)))
            ->delete();

        $user->tokens()->when($keepTokenId, fn ($q) => $q->where('id', '!=', $keepTokenId))->delete();
    }

    public function everything(User $user): void
    {
        $this->allExcept($user, null, null);
    }
}
