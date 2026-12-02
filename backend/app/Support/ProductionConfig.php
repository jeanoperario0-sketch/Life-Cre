<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Settings that must hold in production (Phase 13 release review). The app refuses to boot in production
 * when any check fails, so a missing environment value cannot quietly ship debug output, logged reset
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

        return $problems;
    }
}
