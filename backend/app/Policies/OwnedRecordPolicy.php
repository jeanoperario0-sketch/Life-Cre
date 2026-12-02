<?php

namespace App\Policies;

use App\Domain\Identity\Models\User;
use App\Domain\Shared\Models\OwnedModel;

/**
 * Second ownership layer behind the owner scope (ADR-0004): every action on an owned record
 * re-checks owner_id. The scope already turns other accounts' ids into 404s; this catches any
 * code path that bypassed it.
 */
final class OwnedRecordPolicy
{
    public function view(User $user, OwnedModel $record): bool
    {
        return $record->getAttribute('owner_id') === $user->id;
    }

    public function update(User $user, OwnedModel $record): bool
    {
        return $record->getAttribute('owner_id') === $user->id;
    }

    public function delete(User $user, OwnedModel $record): bool
    {
        return $record->getAttribute('owner_id') === $user->id;
    }
}
