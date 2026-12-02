<?php

namespace App\Domain\Shared\Contracts;

/**
 * Removes data the database cascade cannot reach (files, external stores) before the
 * `users` row is deleted (ADR-0013). Must be idempotent.
 */
interface UserDataEraser
{
    public function erase(string $ownerId): void;
}
