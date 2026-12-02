<?php

namespace App\Domain\Notifications\Summaries;

use App\Domain\Reports\Period;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * `summaries:dispatch`, every 15 minutes (FR-NOT-008). Queues one job per member who turned the weekly summary on,
 * once their new week has started: from `weekly_summary_hour` local time on the first day of the week, for
 * `weekly_summary_window_days` days. The job decides quiet hours and inserts at most one notification per week.
 *
 * Like the reminder dispatcher, this is a cross-account read of scheduling columns only (opt-in flag, time zone,
 * first day of week): no member content. It is not wrapped in SystemScope, which would audit every run.
 */
final class DispatchWeeklySummaries
{
    public function __invoke(?CarbonImmutable $now = null): int
    {
        $now ??= CarbonImmutable::now();
        $hour = (int) config('lifeos.weekly_summary_hour');
        $window = (int) config('lifeos.weekly_summary_window_days');

        $members = DB::table('notification_preferences AS p')
            ->join('users AS u', 'u.id', '=', 'p.owner_id')
            ->where('p.category', 'weekly_summary')->where('p.channel', 'in_app')->where('p.is_enabled', true)
            ->where('u.state', 'active')
            ->orderBy('u.id')
            ->select('u.id', 'u.time_zone', 'u.week_start');

        $queued = 0;
        foreach ($members->lazyById(500, 'u.id', 'id') as $member) {
            $week = self::dueWeek($now, $member->time_zone, (int) $member->week_start, $hour, $window);
            if ($week === null) {
                continue;
            }
            $sent = DB::table('notifications')->where('owner_id', $member->id)->where('category', 'weekly_summary')
                ->whereRaw("data->>'week' = ?", [$week])->exists();
            if (! $sent) {
                SendWeeklySummary::dispatch($member->id, $week);
                $queued++;
            }
        }

        return $queued;
    }

    /** The week (its first local date) whose summary is due at $now, or null outside the sending window. */
    public static function dueWeek(CarbonImmutable $now, string $timeZone, int $weekStart, int $hour, int $window): ?string
    {
        $local = $now->setTimezone($timeZone);
        $today = $local->toDateString();
        $current = Period::weekStartOf($today, $weekStart);
        if ($today >= Period::addDays($current, $window)) {
            return null;
        }
        if ($today === $current && (int) $local->format('G') < $hour) {
            return null;
        }

        return Period::addDays($current, -7);
    }
}
