<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Notifications (ERD §5.4, R1 part) and privacy / reliability tables (ERD §5.14). Local/CI rollback only. */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE notifications (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at  timestamptz NOT NULL DEFAULT now(),
              category    text        NOT NULL CHECK (category IN ('account_security','habit_reminder','routine_reminder',
                                        'task_reminder','journal_prompt','weekly_summary','export_ready')),
              message_key text        NOT NULL CHECK (char_length(message_key) <= 100),
              data        jsonb       NOT NULL DEFAULT '{}'::jsonb,
              read_at     timestamptz NULL
            );
            CREATE INDEX notifications_owner_created_idx ON notifications (owner_id, created_at DESC, id DESC);
            CREATE INDEX notifications_owner_unread_idx ON notifications (owner_id) WHERE read_at IS NULL;
            CREATE INDEX notifications_created_idx ON notifications (created_at);

            CREATE TABLE notification_preferences (
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              category   text        NOT NULL CHECK (category IN ('account_security','habit_reminder','routine_reminder',
                                       'task_reminder','journal_prompt','weekly_summary','export_ready')),
              channel    text        NOT NULL CHECK (channel IN ('in_app','email','push')),
              is_enabled boolean     NOT NULL,
              updated_at timestamptz NOT NULL DEFAULT now(),
              PRIMARY KEY (owner_id, category, channel),
              CONSTRAINT security_email_always_on_ck
                CHECK (NOT (category IN ('account_security','export_ready') AND channel = 'email' AND is_enabled = false))
            );

            CREATE TABLE notification_settings (
              owner_id    uuid        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
              quiet_start time        NULL,
              quiet_end   time        NULL,
              version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              updated_at  timestamptz NOT NULL DEFAULT now(),
              CHECK ((quiet_start IS NULL AND quiet_end IS NULL)
                  OR (quiet_start IS NOT NULL AND quiet_end IS NOT NULL AND quiet_start <> quiet_end))
            );

            CREATE TABLE data_exports (
              id            uuid        PRIMARY KEY,
              owner_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at    timestamptz NOT NULL DEFAULT now(),
              status        text        NOT NULL DEFAULT 'queued'
                            CHECK (status IN ('queued','running','ready','expired','failed','cancelled')),
              storage_key   text        NULL CHECK (char_length(storage_key) <= 512),
              byte_size     bigint      NULL CHECK (byte_size > 0),
              started_at    timestamptz NULL,
              completed_at  timestamptz NULL,
              expires_at    timestamptz NULL,
              downloaded_at timestamptz NULL,
              failure_code  text        NULL CHECK (char_length(failure_code) <= 60),
              CHECK (status <> 'ready' OR (storage_key IS NOT NULL AND expires_at IS NOT NULL))
            );
            CREATE INDEX data_exports_owner_idx ON data_exports (owner_id, created_at DESC);
            CREATE INDEX data_exports_expiry_idx ON data_exports (expires_at) WHERE status = 'ready';
            CREATE UNIQUE INDEX data_exports_one_active_uq ON data_exports (owner_id) WHERE status IN ('queued','running');

            CREATE TABLE account_deletions (
              id           uuid        PRIMARY KEY,
              owner_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              status       text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','cancelled')),
              requested_at timestamptz NOT NULL DEFAULT now(),
              cancel_until timestamptz NOT NULL,
              started_at   timestamptz NULL,
              CHECK (cancel_until >= requested_at)
            );
            CREATE UNIQUE INDEX account_deletions_one_open_uq ON account_deletions (owner_id) WHERE status IN ('pending','processing');
            CREATE INDEX account_deletions_due_idx ON account_deletions (cancel_until) WHERE status = 'pending';

            CREATE TABLE deletion_ledger (
              account_id uuid        PRIMARY KEY,
              deleted_at timestamptz NOT NULL
            );
            CREATE INDEX deletion_ledger_deleted_idx ON deletion_ledger (deleted_at);

            CREATE TABLE idempotency_keys (
              owner_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              key           text        NOT NULL CHECK (char_length(key) BETWEEN 8 AND 255),
              request_hash  char(64)    NOT NULL,
              status        text        NOT NULL CHECK (status IN ('processing','done')),
              response_code smallint    NULL CHECK (response_code BETWEEN 100 AND 599),
              response_body jsonb       NULL,
              created_at    timestamptz NOT NULL DEFAULT now(),
              PRIMARY KEY (owner_id, key),
              CHECK ((status = 'done') = (response_code IS NOT NULL))
            );
            CREATE INDEX idempotency_keys_created_idx ON idempotency_keys (created_at);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS idempotency_keys, deletion_ledger, account_deletions, data_exports, notification_settings, notification_preferences, notifications;');
    }
};
