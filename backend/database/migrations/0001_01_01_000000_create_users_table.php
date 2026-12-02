<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Identity core (docs/database/ERD.md §5.2, ADR-0017).
 * Raw SQL so PostgreSQL CHECK, partial index and composite-unique constraints match the spec exactly.
 * down() is for local and CI only; never run against production (ERD §10.2).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE EXTENSION IF NOT EXISTS btree_gist;

            CREATE TABLE users (
              id                        uuid         PRIMARY KEY,
              email                     text         NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
              email_verified_at         timestamptz  NULL,
              password                  text         NOT NULL,
              two_factor_secret         text         NULL,
              two_factor_recovery_codes jsonb        NULL,
              two_factor_confirmed_at   timestamptz  NULL,
              display_name              text         NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
              state                     text         NOT NULL DEFAULT 'pending_verification'
                                        CHECK (state IN ('pending_verification','active','pending_deletion','disabled')),
              time_zone                 text         NOT NULL CHECK (char_length(time_zone) BETWEEN 1 AND 64),
              locale                    text         NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
              currency                  char(3)      NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
              week_start                smallint     NOT NULL CHECK (week_start BETWEEN 1 AND 7),
              theme                     text         NOT NULL DEFAULT 'system' CHECK (theme IN ('light','dark','system')),
              units                     text         NOT NULL CHECK (units IN ('metric','imperial')),
              password_changed_at       timestamptz  NULL,
              last_sign_in_at           timestamptz  NULL,
              version                   integer      NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at                timestamptz  NOT NULL DEFAULT now(),
              updated_at                timestamptz  NOT NULL DEFAULT now(),
              CONSTRAINT users_id_currency_uq UNIQUE (id, currency)
            );
            CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));
            CREATE INDEX users_unverified_idx ON users (created_at) WHERE state = 'pending_verification';
            CREATE INDEX users_pending_deletion_idx ON users (id) WHERE state = 'pending_deletion';

            CREATE TABLE password_reset_tokens (
              email      text        PRIMARY KEY,
              token      text        NOT NULL,
              created_at timestamptz NULL
            );
            CREATE INDEX password_reset_tokens_created_idx ON password_reset_tokens (created_at);

            -- id holds sha256(session id), never the id itself (ADR-0017).
            CREATE TABLE sessions (
              id            varchar(255) PRIMARY KEY,
              user_id       uuid         NULL REFERENCES users(id) ON DELETE CASCADE,
              ip_address    varchar(45)  NULL,
              user_agent    text         NULL,
              payload       text         NOT NULL,
              last_activity integer      NOT NULL
            );
            CREATE INDEX sessions_user_id_idx ON sessions (user_id);
            CREATE INDEX sessions_last_activity_idx ON sessions (last_activity);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS sessions; DROP TABLE IF EXISTS password_reset_tokens; DROP TABLE IF EXISTS users;');
    }
};
