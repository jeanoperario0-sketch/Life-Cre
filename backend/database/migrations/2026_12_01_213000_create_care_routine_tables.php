<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 07 — care routines (ERD §5.6, FR-PHY-004, US-024).
 * Steps are archived, never deleted, so past completion stays true. A check is one row per step and
 * local date; unchecking deletes it. Local/CI rollback only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE care_routines (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at  timestamptz NOT NULL DEFAULT now(),
              updated_at  timestamptz NOT NULL DEFAULT now(),
              name        text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
              time_of_day text        NOT NULL CHECK (time_of_day IN ('morning','midday','evening','night','any')),
              weekdays    smallint    NOT NULL CHECK (weekdays BETWEEN 1 AND 127),
              position    integer     NOT NULL CHECK (position >= 0),
              archived_at timestamptz NULL,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX care_routines_owner_idx ON care_routines (owner_id, position) WHERE archived_at IS NULL;

            CREATE TABLE care_routine_steps (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at  timestamptz NOT NULL DEFAULT now(),
              updated_at  timestamptz NOT NULL DEFAULT now(),
              routine_id  uuid        NOT NULL,
              name        text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
              position    integer     NOT NULL CHECK (position >= 0),
              archived_at timestamptz NULL,
              FOREIGN KEY (routine_id, owner_id) REFERENCES care_routines(id, owner_id) ON DELETE CASCADE,
              UNIQUE (id, owner_id)
            );
            CREATE UNIQUE INDEX care_routine_steps_position_uq ON care_routine_steps (routine_id, position) WHERE archived_at IS NULL;

            CREATE TABLE care_routine_checks (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at timestamptz NOT NULL DEFAULT now(),
              step_id    uuid        NOT NULL,
              local_date date        NOT NULL,
              checked_at timestamptz NOT NULL,
              FOREIGN KEY (step_id, owner_id) REFERENCES care_routine_steps(id, owner_id) ON DELETE CASCADE,
              UNIQUE (step_id, local_date)
            );
            CREATE INDEX care_routine_checks_owner_date_idx ON care_routine_checks (owner_id, local_date);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS care_routine_checks; DROP TABLE IF EXISTS care_routine_steps; DROP TABLE IF EXISTS care_routines;');
    }
};
