<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Tokens, invitations, consents, module visibility (ERD §5.2). Local/CI rollback only. */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE personal_access_tokens (
              id             bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
              tokenable_type text         NOT NULL CHECK (tokenable_type = 'user'),
              tokenable_id   uuid         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              name           text         NOT NULL CHECK (char_length(name) <= 120),
              token          char(64)     NOT NULL UNIQUE,
              abilities      text         NULL,
              last_used_at   timestamptz  NULL,
              expires_at     timestamptz  NULL,
              created_at     timestamptz  NOT NULL DEFAULT now(),
              updated_at     timestamptz  NOT NULL DEFAULT now()
            );
            CREATE INDEX pat_tokenable_idx ON personal_access_tokens (tokenable_type, tokenable_id);
            CREATE INDEX pat_expires_idx ON personal_access_tokens (expires_at);

            CREATE TABLE invitations (
              id          uuid        PRIMARY KEY,
              email       text        NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
              token_hash  char(64)    NOT NULL UNIQUE,
              invited_by  uuid        NULL REFERENCES users(id) ON DELETE SET NULL,
              expires_at  timestamptz NOT NULL,
              used_at     timestamptz NULL,
              used_by     uuid        NULL REFERENCES users(id) ON DELETE SET NULL,
              created_at  timestamptz NOT NULL DEFAULT now(),
              CHECK (used_by IS NULL OR used_at IS NOT NULL)
            );
            CREATE UNIQUE INDEX invitations_open_email_uq ON invitations (lower(email)) WHERE used_at IS NULL;
            CREATE INDEX invitations_expires_idx ON invitations (expires_at);

            CREATE TABLE consents (
              id               uuid        PRIMARY KEY,
              owner_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at       timestamptz NOT NULL DEFAULT now(),
              document         text        NOT NULL CHECK (document IN ('terms','privacy')),
              document_version text        NOT NULL CHECK (char_length(document_version) BETWEEN 1 AND 32),
              accepted_at      timestamptz NOT NULL,
              UNIQUE (owner_id, document, document_version)
            );

            CREATE TABLE user_module_settings (
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              module     text        NOT NULL CHECK (module IN ('self_care','habits','journal','money','plan','growth','insights')),
              is_visible boolean     NOT NULL,
              updated_at timestamptz NOT NULL DEFAULT now(),
              PRIMARY KEY (owner_id, module)
            );

            CREATE TABLE security_events (
              id          uuid        PRIMARY KEY,
              account_id  uuid        NULL,
              actor       text        NOT NULL CHECK (actor IN ('member','operator','system')),
              event_type  text        NOT NULL CHECK (event_type IN (
                            'sign_in_succeeded','sign_in_failed','signed_out','password_changed','password_reset',
                            'email_change_requested','email_changed','mfa_enabled','mfa_disabled','recovery_code_used',
                            'session_revoked','token_created','token_revoked','export_requested','export_downloaded',
                            'deletion_requested','deletion_cancelled','deletion_completed','account_disabled',
                            'account_enabled','invitation_created','invitation_revoked','maintenance_scope_used')),
              occurred_at timestamptz NOT NULL DEFAULT now(),
              ip_address  inet        NULL,
              user_agent  text        NULL CHECK (char_length(user_agent) <= 512),
              metadata    jsonb       NOT NULL DEFAULT '{}'::jsonb
            );
            CREATE INDEX security_events_account_idx ON security_events (account_id, occurred_at DESC);
            CREATE INDEX security_events_occurred_idx ON security_events (occurred_at);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS security_events, user_module_settings, consents, invitations, personal_access_tokens;');
    }
};
