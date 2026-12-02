<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Phase 07 — focus sessions (ERD §5.7, FR-MEN-001). One unfinished session per member. Local/CI rollback only. */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE focus_sessions (
              id              uuid        PRIMARY KEY,
              owner_id        uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at      timestamptz NOT NULL DEFAULT now(),
              updated_at      timestamptz NOT NULL DEFAULT now(),
              label           text        NULL CHECK (char_length(label) <= 80),
              planned_minutes smallint    NULL CHECK (planned_minutes BETWEEN 1 AND 480),
              started_at      timestamptz NOT NULL,
              paused_at       timestamptz NULL,
              paused_seconds  integer     NOT NULL DEFAULT 0 CHECK (paused_seconds >= 0),
              ended_at        timestamptz NULL,
              local_date      date        NOT NULL,
              CHECK (ended_at IS NULL OR ended_at >= started_at),
              CHECK (ended_at IS NULL OR paused_at IS NULL)
            );
            CREATE UNIQUE INDEX focus_sessions_one_running_uq ON focus_sessions (owner_id) WHERE ended_at IS NULL;
            CREATE INDEX focus_sessions_owner_date_idx ON focus_sessions (owner_id, local_date DESC, started_at DESC, id DESC);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS focus_sessions;');
    }
};
