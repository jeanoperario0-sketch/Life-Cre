<?php

namespace App\Domain\Identity\Sessions;

use Illuminate\Session\DatabaseSessionHandler;

/**
 * Stores sha256(session id) as the row key (ADR-0017). The cookie still carries the real id;
 * a database leak yields only hashes, which cannot be replayed as session cookies.
 */
final class HashedDatabaseSessionHandler extends DatabaseSessionHandler
{
    public static function hashId(string $sessionId): string
    {
        return hash('sha256', $sessionId);
    }

    public function read($sessionId): string|false
    {
        return parent::read(self::hashId($sessionId));
    }

    public function write($sessionId, $data): bool
    {
        return parent::write(self::hashId($sessionId), $data);
    }

    public function destroy($sessionId): bool
    {
        return parent::destroy(self::hashId($sessionId));
    }
}
