<?php

namespace App\Domain\Shared\Ownership;

use App\Domain\Audit\SecurityEventRecorder;

/**
 * The only way to query owned tables across accounts: retention purges and the deletion pipeline.
 * Every use is audited (`maintenance_scope_used`, ADR-0004).
 */
final class SystemScope
{
    /**
     * @template T
     *
     * @param  callable(): T  $work
     * @return T
     */
    public static function forMaintenance(string $reason, callable $work): mixed
    {
        $context = app(OwnerContext::class);
        app(SecurityEventRecorder::class)->system('maintenance_scope_used', null, ['reason' => $reason]);
        $context->enterMaintenance();
        try {
            return $work();
        } finally {
            $context->leaveMaintenance();
        }
    }
}
