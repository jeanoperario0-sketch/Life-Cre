<?php

namespace App\Domain\Notifications\Reminders;

use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Models\ReminderRule;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Reminder rules for one source record, used by the owning feature module inside the owner's context.
 * Every write recomputes `next_fire_at` from the member's current time zone (EC-01, EC-02).
 */
final class ReminderRules
{
    /** @return list<string> 'HH:MM', ascending */
    public function times(string $sourceType, string $sourceId): array
    {
        return ReminderRule::query()->where('source_type', $sourceType)->where('source_id', $sourceId)
            ->orderBy('local_time')->pluck('local_time')->map(fn (string $t) => substr($t, 0, 5))->all();
    }

    /**
     * Reminder times for many sources of one type in one query.
     *
     * @param  list<string>  $sourceIds
     * @return array<string, list<string>> keyed by source id; sources without reminders are absent
     */
    public function timesMany(string $sourceType, array $sourceIds): array
    {
        if ($sourceIds === []) {
            return [];
        }

        return ReminderRule::query()->where('source_type', $sourceType)->whereIn('source_id', $sourceIds)
            ->orderBy('local_time')->get(['source_id', 'local_time'])
            ->groupBy('source_id')->map(fn ($rows) => $rows->map(fn ($r) => substr($r->local_time, 0, 5))->values()->all())->all();
    }

    /**
     * Replaces the reminder times of a source.
     *
     * @param  list<string>  $times  'HH:MM'
     */
    public function replace(User $user, string $sourceType, string $sourceId, array $times, int $weekdays, bool $enabled = true): void
    {
        $times = array_values(array_unique($times));
        DB::transaction(function () use ($user, $sourceType, $sourceId, $times, $weekdays, $enabled) {
            $existing = ReminderRule::query()->where('source_type', $sourceType)->where('source_id', $sourceId)->get()
                ->keyBy(fn (ReminderRule $r) => substr($r->local_time, 0, 5));
            foreach ($existing as $time => $rule) {
                if (! in_array($time, $times, true)) {
                    $rule->delete();
                }
            }
            foreach ($times as $time) {
                $rule = $existing[$time] ?? new ReminderRule;
                $rule->fill(['source_type' => $sourceType, 'source_id' => $sourceId, 'local_time' => $time]);
                $this->schedule($rule, $user, $weekdays, $enabled)->save();
            }
        });
    }

    /** Applies new days or an archive/restore to every rule of a source. */
    public function reschedule(User $user, string $sourceType, string $sourceId, int $weekdays, bool $enabled): void
    {
        ReminderRule::query()->where('source_type', $sourceType)->where('source_id', $sourceId)->get()
            ->each(fn (ReminderRule $r) => $this->schedule($r, $user, $weekdays, $enabled)->save());
    }

    /**
     * One-time reminder for a source (ADR-0018, task reminders): replaces any rule it had. A null date or time
     * removes the reminder. A moment already past is kept disabled, so it never fires late.
     */
    public function once(User $user, string $sourceType, string $sourceId, ?string $date, ?string $time): void
    {
        DB::transaction(function () use ($user, $sourceType, $sourceId, $date, $time) {
            $this->deleteFor($sourceType, $sourceId);
            if ($date === null || $time === null) {
                return;
            }
            $rule = (new ReminderRule)->fill(['source_type' => $sourceType, 'source_id' => $sourceId, 'local_time' => substr($time, 0, 5), 'fire_on' => $date]);
            $this->schedule($rule, $user, 1 << ((int) CarbonImmutable::parse($date)->format('N') - 1), true)->save();
        });
    }

    /** @return array{date: string, time: string}|null the one-time reminder of a source, if any */
    public function onceFor(string $sourceType, string $sourceId): ?array
    {
        $rule = ReminderRule::query()->where('source_type', $sourceType)->where('source_id', $sourceId)->whereNotNull('fire_on')->first();

        return $rule ? ['date' => $rule->fire_on->toDateString(), 'time' => substr($rule->local_time, 0, 5)] : null;
    }

    public function deleteFor(string $sourceType, string $sourceId): void
    {
        ReminderRule::query()->where('source_type', $sourceType)->where('source_id', $sourceId)->delete();
    }

    /** EC-01: after a time-zone change, reminders follow the new zone from now on. */
    public function rezone(User $user): void
    {
        ReminderRule::query()->get()->each(fn (ReminderRule $r) => $this->schedule($r, $user, $r->weekdays, $r->is_enabled)->save());
    }

    private function schedule(ReminderRule $rule, User $user, int $weekdays, bool $enabled): ReminderRule
    {
        $now = CarbonImmutable::now();
        $next = match (true) {
            ! $enabled => null,
            $rule->fire_on !== null => NextFireTime::once($rule->local_time, $rule->fire_on->toDateString(), $user->time_zone, $now),
            default => NextFireTime::after($rule->local_time, $weekdays, $user->time_zone, $now),
        };

        return $rule->fill([
            'weekdays' => $weekdays,
            'time_zone' => $user->time_zone,
            'is_enabled' => $next !== null,
            'next_fire_at' => $next,
        ]);
    }
}
