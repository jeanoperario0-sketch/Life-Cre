<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 07 R1 self-care slice (ERD §5.6, §5.7, §5.9): water, sleep, mood + emotions,
 * journal entries (gratitude and mood links). Local/CI rollback only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE water_goals (
              id             uuid        PRIMARY KEY,
              owner_id       uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at     timestamptz NOT NULL DEFAULT now(),
              effective_from date        NOT NULL,
              daily_goal_ml  integer     NOT NULL CHECK (daily_goal_ml BETWEEN 1 AND 20000),
              UNIQUE (owner_id, effective_from)
            );

            CREATE TABLE water_entries (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at  timestamptz NOT NULL DEFAULT now(),
              updated_at  timestamptz NOT NULL DEFAULT now(),
              local_date  date        NOT NULL,
              occurred_at timestamptz NOT NULL,
              amount_ml   integer     NOT NULL CHECK (amount_ml BETWEEN 1 AND 5000)
            );
            CREATE INDEX water_entries_owner_date_idx ON water_entries (owner_id, local_date, id);

            CREATE TABLE sleep_logs (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at timestamptz NOT NULL DEFAULT now(),
              updated_at timestamptz NOT NULL DEFAULT now(),
              bed_at     timestamptz NOT NULL,
              wake_at    timestamptz NOT NULL,
              local_date date        NOT NULL,
              quality    smallint    NOT NULL CHECK (quality BETWEEN 1 AND 5),
              note       text        NULL CHECK (char_length(note) <= 4000),
              CHECK (wake_at > bed_at AND wake_at - bed_at <= interval '24 hours'),
              CONSTRAINT sleep_logs_no_overlap_ex
                EXCLUDE USING gist (owner_id WITH =, tstzrange(bed_at, wake_at, '[)') WITH &&)
            );
            CREATE INDEX sleep_logs_owner_date_idx ON sleep_logs (owner_id, local_date DESC, id DESC);

            CREATE TABLE mood_checkins (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at  timestamptz NOT NULL DEFAULT now(),
              updated_at  timestamptz NOT NULL DEFAULT now(),
              mood        smallint    NOT NULL CHECK (mood BETWEEN 1 AND 5),
              note        text        NULL CHECK (char_length(note) <= 4000),
              occurred_at timestamptz NOT NULL,
              local_date  date        NOT NULL,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX mood_checkins_owner_date_idx ON mood_checkins (owner_id, local_date DESC, occurred_at DESC, id DESC);

            CREATE TABLE emotion_tags (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at timestamptz NOT NULL DEFAULT now(),
              name       text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
              UNIQUE (id, owner_id)
            );
            CREATE UNIQUE INDEX emotion_tags_owner_name_uq ON emotion_tags (owner_id, lower(name));

            -- Predefined tag codes are placeholder content pending approval with OQ-13 (DB-05).
            CREATE TABLE mood_checkin_tags (
              id              uuid        PRIMARY KEY,
              owner_id        uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at      timestamptz NOT NULL DEFAULT now(),
              mood_checkin_id uuid        NOT NULL,
              tag_code        text        NULL CHECK (tag_code IN ('calm','happy','grateful','hopeful','proud','tired','stressed',
                                                                    'anxious','sad','angry','lonely','overwhelmed')),
              emotion_tag_id  uuid        NULL,
              CHECK (num_nonnulls(tag_code, emotion_tag_id) = 1),
              FOREIGN KEY (mood_checkin_id, owner_id) REFERENCES mood_checkins(id, owner_id) ON DELETE CASCADE,
              FOREIGN KEY (emotion_tag_id, owner_id) REFERENCES emotion_tags(id, owner_id) ON DELETE CASCADE,
              UNIQUE NULLS NOT DISTINCT (mood_checkin_id, tag_code, emotion_tag_id)
            );

            -- C0 content. Empty until prompts are approved (OQ-13); Today then shows no prompt.
            CREATE TABLE journal_prompts (
              code            text        PRIMARY KEY CHECK (code ~ '^[a-z0-9_]{2,60}$'),
              kind            text        NOT NULL CHECK (kind IN ('daily','reflection_daily','reflection_weekly')),
              text            text        NOT NULL CHECK (char_length(text) <= 300),
              content_version text        NOT NULL,
              is_active       boolean     NOT NULL DEFAULT true,
              created_at      timestamptz NOT NULL DEFAULT now()
            );

            CREATE TABLE journal_entries (
              id              uuid        PRIMARY KEY,
              owner_id        uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at      timestamptz NOT NULL DEFAULT now(),
              updated_at      timestamptz NOT NULL DEFAULT now(),
              entry_type      text        NOT NULL CHECK (entry_type IN ('free','gratitude','reflection')),
              body_format     text        NOT NULL CHECK (body_format IN ('rich_text_v1','gratitude_items_v1','reflection_answers_v1')),
              entry_date      date        NOT NULL,
              title           text        NULL CHECK (char_length(title) <= 1000),
              body            text        NOT NULL CHECK (char_length(body) <= 200000),
              prompt_code     text        NULL REFERENCES journal_prompts(code) ON DELETE SET NULL,
              mood_checkin_id uuid        NULL,
              CHECK ((entry_type = 'free' AND body_format = 'rich_text_v1')
                  OR (entry_type = 'gratitude' AND body_format = 'gratitude_items_v1')
                  OR (entry_type = 'reflection' AND body_format = 'reflection_answers_v1')),
              FOREIGN KEY (mood_checkin_id, owner_id) REFERENCES mood_checkins(id, owner_id)
                  ON DELETE SET NULL (mood_checkin_id),
              UNIQUE (id, owner_id)
            );
            CREATE INDEX journal_entries_owner_date_idx ON journal_entries (owner_id, entry_date DESC, id DESC);
            CREATE INDEX journal_entries_owner_type_idx ON journal_entries (owner_id, entry_type, entry_date DESC, id DESC);
            CREATE INDEX journal_entries_mood_idx ON journal_entries (mood_checkin_id) WHERE mood_checkin_id IS NOT NULL;
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS journal_entries, journal_prompts, mood_checkin_tags, emotion_tags, mood_checkins, sleep_logs, water_entries, water_goals;');
    }
};
