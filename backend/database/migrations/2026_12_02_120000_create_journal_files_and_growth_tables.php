<?php

use App\Domain\Shared\Crypto\DataCipher;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 09 (ERD §5.5, §5.9, §5.10; ADR-0008, ADR-0012, ADR-0020).
 *
 * 1. Encrypts the journal text written before ADR-0008 was approved (Phase 07 gratitude entries).
 * 2. Widens journal_entries.title for ciphertext (a 200-character title can exceed 1,000 stored characters).
 * 3. Creates drafts, tags, notes, reflection templates, file objects, attachments and personal development.
 *
 * Local/CI rollback only (never run down() in production): down() drops the new tables but cannot
 * restore plaintext, by design.
 */
return new class extends Migration
{
    public function up(): void
    {
        $cipher = app(DataCipher::class);
        DB::table('journal_entries')->orderBy('id')->chunkById(500, function ($rows) use ($cipher) {
            foreach ($rows as $row) {
                $changes = [];
                if (! DataCipher::isCiphertext($row->body)) {
                    $changes['body'] = $cipher->encrypt($row->body, 'journal_entries.body');
                }
                if ($row->title !== null && ! DataCipher::isCiphertext($row->title)) {
                    $changes['title'] = $cipher->encrypt($row->title, 'journal_entries.title');
                }
                if ($changes !== []) {
                    DB::table('journal_entries')->where('id', $row->id)->update($changes);
                }
            }
        });

        DB::unprepared(<<<'SQL'
            ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_title_check;
            ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_title_check CHECK (char_length(title) <= 4000);

            CREATE TABLE journal_drafts (
              id               uuid        PRIMARY KEY,
              owner_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at       timestamptz NOT NULL DEFAULT now(),
              updated_at       timestamptz NOT NULL DEFAULT now(),
              journal_entry_id uuid        NULL,
              entry_type       text        NOT NULL CHECK (entry_type IN ('free','gratitude','reflection')),
              entry_date       date        NOT NULL,
              title            text        NULL CHECK (char_length(title) <= 4000),
              body             text        NOT NULL CHECK (char_length(body) <= 200000),
              FOREIGN KEY (journal_entry_id, owner_id) REFERENCES journal_entries(id, owner_id) ON DELETE CASCADE,
              UNIQUE NULLS NOT DISTINCT (owner_id, journal_entry_id)
            );
            CREATE INDEX journal_drafts_updated_idx ON journal_drafts (updated_at);

            CREATE TABLE journal_tags (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at timestamptz NOT NULL DEFAULT now(),
              name       text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
              UNIQUE (id, owner_id)
            );
            CREATE UNIQUE INDEX journal_tags_owner_name_uq ON journal_tags (owner_id, lower(name));

            CREATE TABLE journal_entry_tags (
              owner_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              journal_entry_id uuid NOT NULL,
              tag_id           uuid NOT NULL,
              PRIMARY KEY (journal_entry_id, tag_id),
              FOREIGN KEY (journal_entry_id, owner_id) REFERENCES journal_entries(id, owner_id) ON DELETE CASCADE,
              FOREIGN KEY (tag_id, owner_id) REFERENCES journal_tags(id, owner_id) ON DELETE CASCADE
            );
            CREATE INDEX journal_entry_tags_tag_idx ON journal_entry_tags (owner_id, tag_id);

            CREATE TABLE notes (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at timestamptz NOT NULL DEFAULT now(),
              updated_at timestamptz NOT NULL DEFAULT now(),
              title      text        NULL CHECK (char_length(title) <= 4000),
              body       text        NOT NULL CHECK (char_length(body) <= 200000),
              is_pinned  boolean     NOT NULL DEFAULT false,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX notes_owner_idx ON notes (owner_id, is_pinned DESC, updated_at DESC, id DESC);

            CREATE TABLE note_tags (
              owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              note_id  uuid NOT NULL,
              tag_id   uuid NOT NULL,
              PRIMARY KEY (note_id, tag_id),
              FOREIGN KEY (note_id, owner_id) REFERENCES notes(id, owner_id) ON DELETE CASCADE,
              FOREIGN KEY (tag_id, owner_id) REFERENCES journal_tags(id, owner_id) ON DELETE CASCADE
            );
            CREATE INDEX note_tags_tag_idx ON note_tags (owner_id, tag_id);

            -- ADR-0020: member-written reflection templates (OQ-13 leaves shipped prompts empty).
            CREATE TABLE reflection_templates (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at timestamptz NOT NULL DEFAULT now(),
              updated_at timestamptz NOT NULL DEFAULT now(),
              name       text        NOT NULL CHECK (char_length(name) <= 4000),
              questions  text        NOT NULL CHECK (char_length(questions) <= 40000),
              UNIQUE (id, owner_id)
            );
            CREATE INDEX reflection_templates_owner_idx ON reflection_templates (owner_id, created_at);

            CREATE TABLE file_objects (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at  timestamptz NOT NULL DEFAULT now(),
              purpose     text        NOT NULL CHECK (purpose IN ('journal_attachment','meal_photo','avatar')),
              storage_key text        NOT NULL UNIQUE CHECK (char_length(storage_key) <= 512),
              mime_type   text        NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp','image/heic')),
              byte_size   bigint      NOT NULL CHECK (byte_size > 0),
              width_px    integer     NULL CHECK (width_px > 0),
              height_px   integer     NULL CHECK (height_px > 0),
              sha256      char(64)    NOT NULL,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX file_objects_owner_idx ON file_objects (owner_id, created_at DESC);
            CREATE UNIQUE INDEX file_objects_one_avatar_uq ON file_objects (owner_id) WHERE purpose = 'avatar';

            CREATE TABLE journal_entry_attachments (
              owner_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              journal_entry_id uuid        NOT NULL,
              file_object_id   uuid        NOT NULL,
              position         smallint    NOT NULL CHECK (position BETWEEN 0 AND 19),
              created_at       timestamptz NOT NULL DEFAULT now(),
              PRIMARY KEY (journal_entry_id, file_object_id),
              FOREIGN KEY (journal_entry_id, owner_id) REFERENCES journal_entries(id, owner_id) ON DELETE CASCADE,
              FOREIGN KEY (file_object_id, owner_id) REFERENCES file_objects(id, owner_id) ON DELETE CASCADE
            );
            CREATE INDEX journal_entry_attachments_file_idx ON journal_entry_attachments (file_object_id);

            CREATE TABLE skills (
              id            uuid        PRIMARY KEY,
              owner_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version       integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at    timestamptz NOT NULL DEFAULT now(),
              updated_at    timestamptz NOT NULL DEFAULT now(),
              name          text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
              life_area     text        NULL CHECK (char_length(life_area) <= 40),
              current_level smallint    NOT NULL CHECK (current_level BETWEEN 1 AND 5),
              target_level  smallint    NOT NULL CHECK (target_level BETWEEN 1 AND 5),
              notes         text        NULL CHECK (char_length(notes) <= 4000),
              archived_at   timestamptz NULL,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX skills_owner_idx ON skills (owner_id) WHERE archived_at IS NULL;

            CREATE TABLE courses (
              id               uuid        PRIMARY KEY,
              owner_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version          integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at       timestamptz NOT NULL DEFAULT now(),
              updated_at       timestamptz NOT NULL DEFAULT now(),
              title            text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
              provider         text        NULL CHECK (char_length(provider) <= 120),
              url              text        NULL CHECK (char_length(url) <= 2048 AND url ~* '^https?://'),
              status           text        NOT NULL CHECK (status IN ('planned','in_progress','completed','dropped')),
              progress_mode    text        NOT NULL CHECK (progress_mode IN ('lessons','percent')),
              lessons_done     smallint    NULL CHECK (lessons_done >= 0),
              lessons_total    smallint    NULL CHECK (lessons_total > 0),
              progress_percent smallint    NULL CHECK (progress_percent BETWEEN 0 AND 100),
              started_on       date        NULL,
              finished_on      date        NULL,
              CHECK ((progress_mode = 'lessons' AND lessons_total IS NOT NULL AND lessons_done IS NOT NULL
                      AND lessons_done <= lessons_total AND progress_percent IS NULL)
                  OR (progress_mode = 'percent' AND progress_percent IS NOT NULL AND lessons_done IS NULL AND lessons_total IS NULL)),
              CHECK (finished_on IS NULL OR started_on IS NULL OR finished_on >= started_on),
              UNIQUE (id, owner_id)
            );
            CREATE INDEX courses_owner_status_idx ON courses (owner_id, status);

            CREATE TABLE library_items (
              id               uuid        PRIMARY KEY,
              owner_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version          integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at       timestamptz NOT NULL DEFAULT now(),
              updated_at       timestamptz NOT NULL DEFAULT now(),
              title            text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 300),
              creator          text        NULL CHECK (char_length(creator) <= 200),
              item_type        text        NOT NULL CHECK (item_type IN ('book','audiobook','article','podcast','video','other')),
              status           text        NOT NULL CHECK (status IN ('want','in_progress','finished','abandoned')),
              progress_mode    text        NOT NULL CHECK (progress_mode IN ('pages','percent')),
              current_page     integer     NULL CHECK (current_page >= 0),
              total_pages      integer     NULL CHECK (total_pages > 0),
              progress_percent smallint    NULL CHECK (progress_percent BETWEEN 0 AND 100),
              rating           smallint    NULL CHECK (rating BETWEEN 1 AND 5),
              notes            text        NULL CHECK (char_length(notes) <= 4000),
              CHECK ((progress_mode = 'pages' AND total_pages IS NOT NULL AND current_page IS NOT NULL
                      AND current_page <= total_pages AND progress_percent IS NULL)
                  OR (progress_mode = 'percent' AND progress_percent IS NOT NULL AND current_page IS NULL AND total_pages IS NULL)),
              UNIQUE (id, owner_id)
            );
            CREATE INDEX library_items_owner_status_idx ON library_items (owner_id, status);

            CREATE TABLE learning_sessions (
              id               uuid        PRIMARY KEY,
              owner_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version          integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at       timestamptz NOT NULL DEFAULT now(),
              updated_at       timestamptz NOT NULL DEFAULT now(),
              skill_id         uuid        NULL,
              course_id        uuid        NULL,
              library_item_id  uuid        NULL,
              local_date       date        NOT NULL,
              duration_minutes smallint    NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
              note             text        NULL CHECK (char_length(note) <= 4000),
              CHECK (num_nonnulls(skill_id, course_id, library_item_id) = 1),
              FOREIGN KEY (skill_id, owner_id)        REFERENCES skills(id, owner_id)        ON DELETE CASCADE,
              FOREIGN KEY (course_id, owner_id)       REFERENCES courses(id, owner_id)       ON DELETE CASCADE,
              FOREIGN KEY (library_item_id, owner_id) REFERENCES library_items(id, owner_id) ON DELETE CASCADE,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX learning_sessions_owner_date_idx ON learning_sessions (owner_id, local_date DESC);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS learning_sessions, library_items, courses, skills, journal_entry_attachments, file_objects, reflection_templates, note_tags, notes, journal_entry_tags, journal_tags, journal_drafts;');
    }
};
