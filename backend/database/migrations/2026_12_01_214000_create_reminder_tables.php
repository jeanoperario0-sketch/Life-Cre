<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Reminders (ERD §5.4, ADR-0009, FR-NOT-002/007). Built in Phase 07 for care routines; habits, routine
 * blocks, tasks and journal prompts will register their own ReminderSource later.
 * `time_zone` and `next_fire_at` are derived (ERD §1.7). Local/CI rollback only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE reminder_rules (
              id           uuid        PRIMARY KEY,
              owner_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version      integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at   timestamptz NOT NULL DEFAULT now(),
              updated_at   timestamptz NOT NULL DEFAULT now(),
              source_type  text        NOT NULL CHECK (source_type IN ('habit','care_routine','routine_block','task','journal_prompt')),
              source_id    uuid        NULL,
              local_time   time        NOT NULL,
              weekdays     smallint    NOT NULL CHECK (weekdays BETWEEN 1 AND 127),
              time_zone    text        NOT NULL CHECK (char_length(time_zone) BETWEEN 1 AND 64),
              is_enabled   boolean     NOT NULL DEFAULT true,
              next_fire_at timestamptz NULL,
              CHECK ((source_type = 'journal_prompt') = (source_id IS NULL)),
              CHECK (is_enabled OR next_fire_at IS NULL),
              UNIQUE NULLS NOT DISTINCT (owner_id, source_type, source_id, local_time)
            );
            CREATE INDEX reminder_rules_due_idx ON reminder_rules (next_fire_at) WHERE is_enabled;
            CREATE INDEX reminder_rules_source_idx ON reminder_rules (owner_id, source_type, source_id);

            CREATE TABLE reminder_deliveries (
              id            uuid        PRIMARY KEY,
              owner_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              rule_id       uuid        NOT NULL REFERENCES reminder_rules(id) ON DELETE CASCADE,
              scheduled_for timestamptz NOT NULL,
              deliver_after timestamptz NOT NULL,
              status        text        NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','deferred','delivered','skipped','failed')),
              skip_reason   text        NULL CHECK (skip_reason IN ('already_satisfied','category_disabled','module_hidden','rule_disabled')),
              attempts      smallint    NOT NULL DEFAULT 0 CHECK (attempts >= 0),
              delivered_at  timestamptz NULL,
              created_at    timestamptz NOT NULL DEFAULT now(),
              updated_at    timestamptz NOT NULL DEFAULT now(),
              UNIQUE (rule_id, scheduled_for),
              CHECK ((status = 'skipped') = (skip_reason IS NOT NULL)),
              CHECK ((status = 'delivered') = (delivered_at IS NOT NULL))
            );
            CREATE INDEX reminder_deliveries_pending_idx ON reminder_deliveries (deliver_after) WHERE status IN ('pending','deferred');
            CREATE INDEX reminder_deliveries_created_idx ON reminder_deliveries (created_at);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS reminder_deliveries; DROP TABLE IF EXISTS reminder_rules;');
    }
};
