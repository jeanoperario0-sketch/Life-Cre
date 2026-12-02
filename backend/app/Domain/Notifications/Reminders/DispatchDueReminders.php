<?php

namespace App\Domain\Notifications\Reminders;

use App\Domain\Notifications\Jobs\DeliverReminder;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * `reminders:dispatch`, every minute (ADR-0009 §6, W-07).
 *
 * This is the one cross-account read of reminder tables. It uses the query builder (no owner scope),
 * reads scheduling columns only (no member content), and hands each delivery to a job that runs in
 * that member's owner context. It is not wrapped in SystemScope because that would audit every minute;
 * see docs/architecture/07-security-implementation.md.
 */
final class DispatchDueReminders
{
    private const BATCH = 1000;

    public function __invoke(?CarbonImmutable $now = null): int
    {
        $now ??= CarbonImmutable::now();

        $ids = DB::transaction(function () use ($now) {
            $due = DB::select(
                'SELECT id, owner_id, next_fire_at, local_time, weekdays, time_zone, fire_on FROM reminder_rules
                 WHERE is_enabled AND next_fire_at <= ? ORDER BY next_fire_at LIMIT '.self::BATCH.' FOR UPDATE SKIP LOCKED',
                [$now->utc()],
            );
            $ids = [];
            foreach ($due as $rule) {
                $scheduled = CarbonImmutable::parse($rule->next_fire_at)->utc();
                $id = (string) Str::uuid7();
                $inserted = DB::table('reminder_deliveries')->insertOrIgnore([
                    'id' => $id,
                    'owner_id' => $rule->owner_id,
                    'rule_id' => $rule->id,
                    'scheduled_for' => $scheduled,
                    'deliver_after' => $scheduled,
                ]);
                if ($inserted === 1) {
                    $ids[] = $id;
                }
                // Missed occurrences (dispatcher downtime) collapse into this one delivery.
                // A one-time rule (ADR-0018) is spent once it fires: no next time. It stays enabled so the
                // delivery job still sends this occurrence.
                DB::table('reminder_rules')->where('id', $rule->id)->update($rule->fire_on !== null
                    ? ['next_fire_at' => null]
                    : ['next_fire_at' => NextFireTime::after($rule->local_time, (int) $rule->weekdays, $rule->time_zone, $now->max($scheduled))]);
            }

            $released = DB::select(
                "UPDATE reminder_deliveries SET status = 'pending', updated_at = now()
                 WHERE id IN (SELECT id FROM reminder_deliveries WHERE status = 'deferred' AND deliver_after <= ?
                              ORDER BY deliver_after LIMIT ".self::BATCH.' FOR UPDATE SKIP LOCKED)
                 RETURNING id',
                [$now->utc()],
            );

            return [...$ids, ...array_map(fn ($r) => $r->id, $released)];
        });

        foreach ($ids as $id) {
            DeliverReminder::dispatch($id);
        }

        return count($ids);
    }
}
