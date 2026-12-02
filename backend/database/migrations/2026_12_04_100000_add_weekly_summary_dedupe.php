<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 11 (FR-NOT-008). At most one weekly-summary notification per member and week, even when the dispatcher,
 * a retried job or two servers race: the insert uses ON CONFLICT DO NOTHING against this index.
 * Additive only (ERD §5.4 addendum, docs/architecture/11-notifications-and-reports.md §3).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE UNIQUE INDEX notifications_weekly_summary_uq ON notifications (owner_id, (data->>'week'))
                WHERE category = 'weekly_summary';
            ALTER TABLE notifications ADD CONSTRAINT notifications_weekly_summary_week_ck
                CHECK (category <> 'weekly_summary' OR (data->>'week') ~ '^\d{4}-\d{2}-\d{2}$');
        SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
            ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_weekly_summary_week_ck;
            DROP INDEX IF EXISTS notifications_weekly_summary_uq;
        SQL);
    }
};
