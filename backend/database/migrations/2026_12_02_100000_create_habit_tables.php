<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 08 — habits (ERD §5.8, FR-HAB-001..006) plus ADR-0018: `habit_skips`, `users.show_streaks`,
 * `reminder_rules.fire_on`. Expand-only. Local/CI rollback only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE habits (
              id              uuid        PRIMARY KEY,
              owner_id        uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at      timestamptz NOT NULL DEFAULT now(),
              updated_at      timestamptz NOT NULL DEFAULT now(),
              name            text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
              description     text        NULL CHECK (char_length(description) <= 1000),
              life_area       text        NULL CHECK (char_length(life_area) <= 40),
              completion_type text        NOT NULL CHECK (completion_type IN ('check','count')),
              daily_target    smallint    NULL,
              position        integer     NOT NULL CHECK (position >= 0),
              archived_at     timestamptz NULL,
              CHECK ((completion_type = 'check' AND daily_target IS NULL)
                  OR (completion_type = 'count' AND daily_target BETWEEN 1 AND 99)),
              UNIQUE (id, owner_id)
            );
            CREATE INDEX habits_owner_active_idx ON habits (owner_id, position) WHERE archived_at IS NULL;

            CREATE TABLE habit_schedules (
              id             uuid        PRIMARY KEY,
              owner_id       uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at     timestamptz NOT NULL DEFAULT now(),
              habit_id       uuid        NOT NULL,
              effective_from date        NOT NULL,
              schedule_type  text        NOT NULL CHECK (schedule_type IN ('daily','weekdays','times_per_week')),
              weekdays       smallint    NULL,
              times_per_week smallint    NULL,
              CHECK ((schedule_type = 'daily'          AND weekdays IS NULL AND times_per_week IS NULL)
                  OR (schedule_type = 'weekdays'       AND weekdays BETWEEN 1 AND 127 AND times_per_week IS NULL)
                  OR (schedule_type = 'times_per_week' AND times_per_week BETWEEN 1 AND 7 AND weekdays IS NULL)),
              FOREIGN KEY (habit_id, owner_id) REFERENCES habits(id, owner_id) ON DELETE CASCADE,
              UNIQUE (habit_id, effective_from)
            );

            CREATE TABLE habit_completions (
              id           uuid        PRIMARY KEY,
              owner_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version      integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at   timestamptz NOT NULL DEFAULT now(),
              updated_at   timestamptz NOT NULL DEFAULT now(),
              habit_id     uuid        NOT NULL,
              local_date   date        NOT NULL,
              count        smallint    NOT NULL DEFAULT 1 CHECK (count BETWEEN 1 AND 99),
              completed_at timestamptz NOT NULL,
              FOREIGN KEY (habit_id, owner_id) REFERENCES habits(id, owner_id) ON DELETE CASCADE,
              UNIQUE (habit_id, local_date)
            );
            CREATE INDEX habit_completions_owner_date_idx ON habit_completions (owner_id, local_date);

            CREATE TABLE habit_skips (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at timestamptz NOT NULL DEFAULT now(),
              habit_id   uuid        NOT NULL,
              local_date date        NOT NULL,
              FOREIGN KEY (habit_id, owner_id) REFERENCES habits(id, owner_id) ON DELETE CASCADE,
              UNIQUE (habit_id, local_date)
            );

            ALTER TABLE users ADD COLUMN show_streaks boolean NOT NULL DEFAULT true;
            ALTER TABLE reminder_rules ADD COLUMN fire_on date NULL;
        SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
            ALTER TABLE reminder_rules DROP COLUMN IF EXISTS fire_on;
            ALTER TABLE users DROP COLUMN IF EXISTS show_streaks;
            DROP TABLE IF EXISTS habit_skips, habit_completions, habit_schedules, habits;
        SQL);
    }
};
