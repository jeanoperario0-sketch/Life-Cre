<?php

namespace App\Domain\Notifications;

use Illuminate\Support\Facades\DB;

/**
 * Notification preferences per category and channel (FR-NOT-003, SRS §7.3). One place decides defaults,
 * locks and whether a delivery is allowed, so the settings screen and every sender agree.
 *
 * Channels: in-app and email only. Reminder email and push are not approved (OQ-04), so their email rows can be
 * stored but nothing sends a reminder by email (docs/architecture/11-notifications-and-reports.md §2).
 * Defaults (proposals pending OQ-04): in-app on, except journal prompt and weekly summary, which are off until the
 * member turns them on (FR-NOT-008); security and export emails always on; export-ready in-app always on (§7.3).
 */
final class Preferences
{
    public const CATEGORIES = ['account_security', 'habit_reminder', 'routine_reminder', 'task_reminder', 'journal_prompt', 'weekly_summary', 'export_ready'];

    public const CHANNELS = ['in_app', 'email'];

    /** Cannot be turned off. */
    public const LOCKED = ['account_security:email', 'export_ready:email', 'export_ready:in_app'];

    /** Off until the member turns them on (FR-NOT-008). */
    public const OFF_BY_DEFAULT = ['journal_prompt:in_app', 'weekly_summary:in_app'];

    public static function isLocked(string $category, string $channel): bool
    {
        return in_array("{$category}:{$channel}", self::LOCKED, true);
    }

    public static function default(string $category, string $channel): bool
    {
        if (self::isLocked($category, $channel)) {
            return true;
        }

        return $channel === 'in_app' && ! in_array("{$category}:{$channel}", self::OFF_BY_DEFAULT, true);
    }

    public static function enabled(string $ownerId, string $category, string $channel): bool
    {
        if (self::isLocked($category, $channel)) {
            return true;
        }
        $stored = DB::table('notification_preferences')->where('owner_id', $ownerId)
            ->where('category', $category)->where('channel', $channel)->value('is_enabled');

        return $stored === null ? self::default($category, $channel) : (bool) $stored;
    }

    /** @return list<array{category: string, channel: string, enabled: bool, locked: bool}> */
    public static function matrix(string $ownerId): array
    {
        $stored = DB::table('notification_preferences')->where('owner_id', $ownerId)->get()
            ->keyBy(fn ($r) => "{$r->category}:{$r->channel}");
        $rows = [];
        foreach (self::CATEGORIES as $category) {
            foreach (self::CHANNELS as $channel) {
                $locked = self::isLocked($category, $channel);
                $row = $stored->get("{$category}:{$channel}");
                $rows[] = [
                    'category' => $category,
                    'channel' => $channel,
                    'enabled' => $locked || ($row === null ? self::default($category, $channel) : (bool) $row->is_enabled),
                    'locked' => $locked,
                ];
            }
        }

        return $rows;
    }
}
