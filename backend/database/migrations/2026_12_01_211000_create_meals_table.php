<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 07 — nutrition notes (ERD §5.6, FR-PHY-005). No nutrient calculation (EX-05).
 * `photo_file_id` from the ERD is deferred: file storage is not built and DB-02 is open.
 * It will be added by a later expand-only migration. Local/CI rollback only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE meals (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at  timestamptz NOT NULL DEFAULT now(),
              updated_at  timestamptz NOT NULL DEFAULT now(),
              meal_type   text        NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner','snack')),
              eaten_at    timestamptz NOT NULL,
              local_date  date        NOT NULL,
              description text        NOT NULL CHECK (char_length(description) BETWEEN 1 AND 1000)
            );
            CREATE INDEX meals_owner_date_idx ON meals (owner_id, local_date DESC, eaten_at DESC, id DESC);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS meals;');
    }
};
