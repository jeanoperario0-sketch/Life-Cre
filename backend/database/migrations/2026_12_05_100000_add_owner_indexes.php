<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 13 (QA). Every owned table gets a full index starting with owner_id, so account deletion
 * (ON DELETE CASCADE from users) and owner-scoped lists that include archived rows do not scan whole tables.
 * Enforced by tests/Feature/Security/SchemaIndexTest.php. Additive only.
 *
 * These tables are small at first release, so plain CREATE INDEX is used. On a large production table,
 * build the index with CREATE INDEX CONCURRENTLY outside a transaction instead.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE INDEX account_deletions_owner_fk_idx ON account_deletions (owner_id);
            CREATE INDEX care_routine_steps_owner_fk_idx ON care_routine_steps (owner_id);
            CREATE INDEX care_routines_owner_fk_idx ON care_routines (owner_id);
            CREATE INDEX event_exceptions_owner_fk_idx ON event_exceptions (owner_id);
            CREATE INDEX goal_links_owner_fk_idx ON goal_links (owner_id);
            CREATE INDEX goal_milestones_owner_fk_idx ON goal_milestones (owner_id);
            CREATE INDEX habit_schedules_owner_fk_idx ON habit_schedules (owner_id);
            CREATE INDEX habit_skips_owner_fk_idx ON habit_skips (owner_id);
            CREATE INDEX habits_owner_fk_idx ON habits (owner_id);
            CREATE INDEX journal_entry_attachments_owner_fk_idx ON journal_entry_attachments (owner_id);
            CREATE INDEX mood_checkin_tags_owner_fk_idx ON mood_checkin_tags (owner_id);
            CREATE INDEX reminder_deliveries_owner_fk_idx ON reminder_deliveries (owner_id);
            CREATE INDEX routine_blocks_owner_fk_idx ON routine_blocks (owner_id);
            CREATE INDEX savings_goals_owner_fk_idx ON savings_goals (owner_id);
            CREATE INDEX skills_owner_fk_idx ON skills (owner_id);
            CREATE INDEX care_routine_steps_routine_idx ON care_routine_steps (routine_id);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
            DROP INDEX IF EXISTS account_deletions_owner_fk_idx;
            DROP INDEX IF EXISTS care_routine_steps_owner_fk_idx;
            DROP INDEX IF EXISTS care_routines_owner_fk_idx;
            DROP INDEX IF EXISTS event_exceptions_owner_fk_idx;
            DROP INDEX IF EXISTS goal_links_owner_fk_idx;
            DROP INDEX IF EXISTS goal_milestones_owner_fk_idx;
            DROP INDEX IF EXISTS habit_schedules_owner_fk_idx;
            DROP INDEX IF EXISTS habit_skips_owner_fk_idx;
            DROP INDEX IF EXISTS habits_owner_fk_idx;
            DROP INDEX IF EXISTS journal_entry_attachments_owner_fk_idx;
            DROP INDEX IF EXISTS mood_checkin_tags_owner_fk_idx;
            DROP INDEX IF EXISTS reminder_deliveries_owner_fk_idx;
            DROP INDEX IF EXISTS routine_blocks_owner_fk_idx;
            DROP INDEX IF EXISTS savings_goals_owner_fk_idx;
            DROP INDEX IF EXISTS skills_owner_fk_idx;
            DROP INDEX IF EXISTS care_routine_steps_routine_idx;
        SQL);
    }
};
