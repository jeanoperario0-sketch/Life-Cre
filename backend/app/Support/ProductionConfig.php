<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Settings that must hold in production and staging (Phase 13 release review, Phase 14). The app refuses to
 * boot in either environment when any check fails, so a missing environment value cannot quietly ship debug output, logged reset
 * links or session cookies over plain HTTP.
 */
final class ProductionConfig
{
    /** @return list<string> one plain sentence per problem; empty when the config is safe */
    public static function problems(): array
    {
        $problems = [];
        if (config('app.debug')) {
            $problems[] = 'APP_DEBUG must be false.';
        }
        if (in_array(config('mail.default'), ['log', 'array'], true)) {
            $problems[] = 'MAIL_MAILER must send real mail; "log" writes reset and verification links to the log.';
        }
        if (config('session.secure') !== true) {
            $problems[] = 'SESSION_SECURE_COOKIE must be true.';
        }
        $stateful = (array) config('sanctum.stateful');
        if ($stateful === [] || collect($stateful)->contains(fn ($d) => Str::startsWith((string) $d, ['localhost', '127.0.0.1', '::1']))) {
            $problems[] = 'SANCTUM_STATEFUL_DOMAINS must list only the production web domain.';
        }
        if (! Str::startsWith((string) config('app.url'), 'https://')) {
            $problems[] = 'APP_URL must use https.';
        }
        if (trim((string) config('lifeos.data_keys')) === '') {
            $problems[] = 'LIFEOS_DATA_KEYS must be set (ADR-0008); journal text would be unreadable without it.';
        }
        // Phase 14 (ADR-0024): containers are replaceable, so nothing durable or shared may live inside one.
        $cache = (string) config('cache.default');
        if (in_array($cache, ['array', 'file', 'null'], true)) {
            $problems[] = 'CACHE_STORE must be shared (failover with redis,database); rate limits would not hold across containers.';
        }
        if ($cache === 'failover' && in_array('array', (array) config('cache.stores.failover.stores'), true)) {
            $problems[] = 'CACHE_FAILOVER_STORES must not include array; rate limits would reset during a Redis outage.';
        }
        if (in_array(config('queue.default'), ['sync', 'deferred', 'background', 'null'], true)) {
            $problems[] = 'QUEUE_CONNECTION must be a real queue (failover with redis,database).';
        }
        foreach (['files' => 'FILES_DISK_DRIVER', 'exports' => 'EXPORTS_DISK_DRIVER'] as $disk => $env) {
            if (config("filesystems.disks.{$disk}.driver") !== 's3') {
                $problems[] = "{$env} must be s3; files inside a container are lost on redeploy.";
            }
        }

        return $problems;
    }
}
