<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 10 finance (ERD §1.3, §5.13; FR-FIN-001..007; ADR-0021).
 *
 * Money is an exact integer count of the currency's minor unit (`amount_minor bigint`) with an ISO 4217
 * code. Every finance row references users(id, currency) with ON UPDATE RESTRICT, so the database itself
 * refuses an account currency change while finance rows exist (FR-FIN-007) and no row can carry another
 * currency than the account's (A-05).
 *
 * Local/CI rollback only (never run down() in production).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE finance_categories (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at timestamptz NOT NULL DEFAULT now(),
              updated_at timestamptz NOT NULL DEFAULT now(),
              kind       text        NOT NULL CHECK (kind IN ('expense','income')),
              name       text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
              is_default boolean     NOT NULL DEFAULT false,
              position   integer     NOT NULL CHECK (position >= 0),
              UNIQUE (id, owner_id),
              CONSTRAINT finance_categories_id_owner_kind_uq UNIQUE (id, owner_id, kind)
            );
            CREATE UNIQUE INDEX finance_categories_owner_name_uq ON finance_categories (owner_id, kind, lower(name));

            CREATE TABLE expenses (
              id            uuid        PRIMARY KEY,
              owner_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version       integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at    timestamptz NOT NULL DEFAULT now(),
              updated_at    timestamptz NOT NULL DEFAULT now(),
              category_id   uuid        NOT NULL,
              category_kind text        GENERATED ALWAYS AS ('expense') STORED,
              amount_minor  bigint      NOT NULL CHECK (amount_minor BETWEEN 1 AND 999999999999999),
              currency      char(3)     NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
              local_date    date        NOT NULL,
              note          text        NULL CHECK (char_length(note) <= 4000),
              FOREIGN KEY (category_id, owner_id, category_kind)
                  REFERENCES finance_categories(id, owner_id, kind) ON DELETE RESTRICT,
              FOREIGN KEY (owner_id, currency)
                  REFERENCES users(id, currency) ON DELETE CASCADE ON UPDATE RESTRICT,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX expenses_owner_date_idx ON expenses (owner_id, local_date DESC, id DESC);
            CREATE INDEX expenses_owner_category_date_idx ON expenses (owner_id, category_id, local_date);

            CREATE TABLE incomes (
              id            uuid        PRIMARY KEY,
              owner_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version       integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at    timestamptz NOT NULL DEFAULT now(),
              updated_at    timestamptz NOT NULL DEFAULT now(),
              category_id   uuid        NOT NULL,
              category_kind text        GENERATED ALWAYS AS ('income') STORED,
              amount_minor  bigint      NOT NULL CHECK (amount_minor BETWEEN 1 AND 999999999999999),
              currency      char(3)     NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
              local_date    date        NOT NULL,
              note          text        NULL CHECK (char_length(note) <= 4000),
              FOREIGN KEY (category_id, owner_id, category_kind)
                  REFERENCES finance_categories(id, owner_id, kind) ON DELETE RESTRICT,
              FOREIGN KEY (owner_id, currency)
                  REFERENCES users(id, currency) ON DELETE CASCADE ON UPDATE RESTRICT,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX incomes_owner_date_idx ON incomes (owner_id, local_date DESC, id DESC);

            CREATE TABLE budgets (
              id                   uuid        PRIMARY KEY,
              owner_id             uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version              integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at           timestamptz NOT NULL DEFAULT now(),
              updated_at           timestamptz NOT NULL DEFAULT now(),
              category_id          uuid        NULL,
              category_kind        text        GENERATED ALWAYS AS ('expense') STORED,
              effective_from_month date        NOT NULL CHECK (extract(day FROM effective_from_month) = 1),
              amount_minor         bigint      NOT NULL CHECK (amount_minor BETWEEN 1 AND 999999999999999),
              currency             char(3)     NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
              FOREIGN KEY (category_id, owner_id, category_kind)
                  REFERENCES finance_categories(id, owner_id, kind) ON DELETE CASCADE,
              FOREIGN KEY (owner_id, currency)
                  REFERENCES users(id, currency) ON DELETE CASCADE ON UPDATE RESTRICT,
              UNIQUE NULLS NOT DISTINCT (owner_id, category_id, effective_from_month),
              UNIQUE (id, owner_id)
            );

            CREATE TABLE savings_goals (
              id                  uuid        PRIMARY KEY,
              owner_id            uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version             integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at          timestamptz NOT NULL DEFAULT now(),
              updated_at          timestamptz NOT NULL DEFAULT now(),
              name                text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
              target_amount_minor bigint      NOT NULL CHECK (target_amount_minor BETWEEN 1 AND 999999999999999),
              currency            char(3)     NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
              target_date         date        NULL,
              archived_at         timestamptz NULL,
              FOREIGN KEY (owner_id, currency)
                  REFERENCES users(id, currency) ON DELETE CASCADE ON UPDATE RESTRICT,
              UNIQUE (id, owner_id)
            );

            CREATE TABLE savings_contributions (
              id              uuid        PRIMARY KEY,
              owner_id        uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at      timestamptz NOT NULL DEFAULT now(),
              updated_at      timestamptz NOT NULL DEFAULT now(),
              savings_goal_id uuid        NOT NULL,
              amount_minor    bigint      NOT NULL CHECK (amount_minor BETWEEN 1 AND 999999999999999),
              currency        char(3)     NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
              local_date      date        NOT NULL,
              note            text        NULL CHECK (char_length(note) <= 4000),
              FOREIGN KEY (savings_goal_id, owner_id) REFERENCES savings_goals(id, owner_id) ON DELETE CASCADE,
              FOREIGN KEY (owner_id, currency)
                  REFERENCES users(id, currency) ON DELETE CASCADE ON UPDATE RESTRICT,
              UNIQUE (id, owner_id)
            );
            CREATE INDEX savings_contributions_goal_idx ON savings_contributions (owner_id, savings_goal_id, local_date);
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS savings_contributions, savings_goals, budgets, incomes, expenses, finance_categories;');
    }
};
