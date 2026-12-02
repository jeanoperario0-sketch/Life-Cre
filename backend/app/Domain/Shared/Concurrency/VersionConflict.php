<?php

namespace App\Domain\Shared\Concurrency;

use Illuminate\Database\Eloquent\Model;
use RuntimeException;

/** Stale `version` on update → HTTP 409 `version_conflict` with the current record (NFR-REL-003). */
final class VersionConflict extends RuntimeException
{
    public function __construct(public readonly ?Model $current)
    {
        parent::__construct('This record changed on another device.');
    }
}
