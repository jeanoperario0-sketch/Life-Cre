<?php

namespace App\Support\Health;

use Illuminate\Support\Facades\Cache;

/**
 * Last-seen times for background processes (ADR-0011 §5, ADR-0024). Values are timestamps only.
 * Stored in the default cache store (Redis with PostgreSQL failover in production).
 */
final class Heartbeat
{
    public static function record(string $name): void
    {
        Cache::put(self::key($name), now()->getTimestamp(), 3600);
    }

    /** Seconds since the last beat, or null if none was recorded within the last hour. */
    public static function age(string $name): ?int
    {
        // Redis returns stored integers as numeric strings; the database store returns them as integers.
        $at = Cache::get(self::key($name));

        return is_numeric($at) ? max(0, now()->getTimestamp() - (int) $at) : null;
    }

    private static function key(string $name): string
    {
        return 'health:heartbeat:'.$name;
    }
}
