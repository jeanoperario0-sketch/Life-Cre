<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Phase 07 — activity / exercise (ERD §5.6, FR-PHY-003). Local/CI rollback only. */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE activity_types (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at timestamptz NOT NULL DEFAULT now(),
              name       text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
              UNIQUE (id, owner_id)
            );
            CREATE UNIQUE INDEX activity_types_owner_name_uq ON activity_types (owner_id, lower(name));

            CREATE TABLE activities (
              id               uuid        PRIMARY KEY,
              owner_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version          integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at       timestamptz NOT NULL DEFAULT now(),
              updated_at       timestamptz NOT NULL DEFAULT now(),
              type_code        text        NULL CHECK (type_code IN ('walk','run','cycle','swim','strength','yoga','sport','other')),
              custom_type_id   uuid        NULL,
              started_at       timestamptz NOT NULL,
              local_date       date        NOT NULL,
              duration_minutes smallint    NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
              distance_m       integer     NULL CHECK (distance_m > 0),
              intensity        text        NOT NULL CHECK (intensity IN ('low','moderate','high')),
              note             text        NULL CHECK (char_length(note) <= 4000),
              CHECK (num_nonnulls(type_code, custom_type_id) = 1),
              FOREIGN KEY (custom_type_id, owner_id) REFERENCES activity_types(id, owner_id) ON DELETE RESTRICT
            );
            CREATE INDEX activities_owner_date_idx ON activities (owner_id, local_date DESC, id DESC);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS activities, activity_types;');
    }
};
