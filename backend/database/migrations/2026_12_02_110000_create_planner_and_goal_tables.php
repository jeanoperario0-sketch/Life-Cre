<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 08 — planner (ERD §5.11: tasks, routine blocks, events, event exceptions) and goals (ERD §5.12).
 * Expand-only. Local/CI rollback only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE TABLE tasks (
              id           uuid        PRIMARY KEY,
              owner_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version      integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at   timestamptz NOT NULL DEFAULT now(),
              updated_at   timestamptz NOT NULL DEFAULT now(),
              title        text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
              notes        text        NULL CHECK (char_length(notes) <= 4000),
              due_date     date        NULL,
              due_time     time        NULL,
              priority     text        NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
              status       text        NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
              completed_at timestamptz NULL,
              recurrence   text        NULL CHECK (recurrence IN ('daily','weekly','monthly')),
              CHECK (due_time IS NULL OR due_date IS NOT NULL),
              CHECK ((status = 'done') = (completed_at IS NOT NULL)),
              CHECK (recurrence IS NULL OR due_date IS NOT NULL),
              UNIQUE (id, owner_id)
            );
            CREATE INDEX tasks_owner_open_due_idx ON tasks (owner_id, due_date) WHERE status = 'open';
            CREATE INDEX tasks_owner_due_idx ON tasks (owner_id, due_date);

            CREATE TABLE routine_blocks (
              id          uuid        PRIMARY KEY,
              owner_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at  timestamptz NOT NULL DEFAULT now(),
              updated_at  timestamptz NOT NULL DEFAULT now(),
              name        text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
              life_area   text        NULL CHECK (char_length(life_area) <= 40),
              start_time  time        NOT NULL,
              end_time    time        NOT NULL,
              weekdays    smallint    NOT NULL CHECK (weekdays BETWEEN 1 AND 127),
              archived_at timestamptz NULL,
              CHECK (start_time <> end_time)
            );
            CREATE INDEX routine_blocks_owner_idx ON routine_blocks (owner_id) WHERE archived_at IS NULL;

            CREATE TABLE events (
              id                uuid        PRIMARY KEY,
              owner_id          uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version           integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at        timestamptz NOT NULL DEFAULT now(),
              updated_at        timestamptz NOT NULL DEFAULT now(),
              title             text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
              is_all_day        boolean     NOT NULL DEFAULT false,
              starts_at         timestamptz NULL,
              ends_at           timestamptz NULL,
              start_date        date        NULL,
              end_date          date        NULL,
              time_zone         text        NOT NULL CHECK (char_length(time_zone) BETWEEN 1 AND 64),
              recurrence        text        NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none','daily','weekly','monthly')),
              recurrence_until  date        NULL,
              previous_event_id uuid        NULL,
              CHECK ((is_all_day AND start_date IS NOT NULL AND end_date IS NOT NULL AND end_date >= start_date
                      AND starts_at IS NULL AND ends_at IS NULL)
                  OR (NOT is_all_day AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at > starts_at
                      AND start_date IS NULL AND end_date IS NULL)),
              CHECK (recurrence <> 'none' OR recurrence_until IS NULL),
              UNIQUE (id, owner_id),
              FOREIGN KEY (previous_event_id, owner_id) REFERENCES events(id, owner_id) ON DELETE SET NULL (previous_event_id)
            );
            CREATE INDEX events_owner_start_idx ON events (owner_id, starts_at);
            CREATE INDEX events_owner_start_date_idx ON events (owner_id, start_date);

            CREATE TABLE event_exceptions (
              id              uuid        PRIMARY KEY,
              owner_id        uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at      timestamptz NOT NULL DEFAULT now(),
              updated_at      timestamptz NOT NULL DEFAULT now(),
              event_id        uuid        NOT NULL,
              occurrence_date date        NOT NULL,
              is_cancelled    boolean     NOT NULL DEFAULT false,
              title           text        NULL CHECK (char_length(title) BETWEEN 1 AND 200),
              starts_at       timestamptz NULL,
              ends_at         timestamptz NULL,
              CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
              FOREIGN KEY (event_id, owner_id) REFERENCES events(id, owner_id) ON DELETE CASCADE,
              UNIQUE (event_id, occurrence_date)
            );

            CREATE TABLE goals (
              id              uuid          PRIMARY KEY,
              owner_id        uuid          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version         integer       NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at      timestamptz   NOT NULL DEFAULT now(),
              updated_at      timestamptz   NOT NULL DEFAULT now(),
              title           text          NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
              description     text          NULL CHECK (char_length(description) <= 4000),
              life_area       text          NULL CHECK (char_length(life_area) <= 40),
              target_date     date          NULL,
              progress_method text          NOT NULL CHECK (progress_method IN ('milestones','numeric')),
              target_value    numeric(14,4) NULL CHECK (target_value > 0),
              current_value   numeric(14,4) NULL CHECK (current_value >= 0),
              unit            text          NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
              status          text          NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','abandoned','archived')),
              completed_at    timestamptz   NULL,
              CHECK ((progress_method = 'numeric' AND target_value IS NOT NULL AND current_value IS NOT NULL AND unit IS NOT NULL)
                  OR (progress_method = 'milestones' AND target_value IS NULL AND current_value IS NULL AND unit IS NULL)),
              CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
              UNIQUE (id, owner_id)
            );
            CREATE INDEX goals_owner_status_idx ON goals (owner_id, status);

            CREATE TABLE goal_milestones (
              id           uuid        PRIMARY KEY,
              owner_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              version      integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
              created_at   timestamptz NOT NULL DEFAULT now(),
              updated_at   timestamptz NOT NULL DEFAULT now(),
              goal_id      uuid        NOT NULL,
              title        text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
              position     integer     NOT NULL CHECK (position >= 0),
              completed_at timestamptz NULL,
              FOREIGN KEY (goal_id, owner_id) REFERENCES goals(id, owner_id) ON DELETE CASCADE,
              UNIQUE (goal_id, position) DEFERRABLE INITIALLY DEFERRED
            );

            CREATE TABLE goal_links (
              id         uuid        PRIMARY KEY,
              owner_id   uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              created_at timestamptz NOT NULL DEFAULT now(),
              goal_id    uuid        NOT NULL,
              habit_id   uuid        NULL,
              task_id    uuid        NULL,
              CHECK (num_nonnulls(habit_id, task_id) = 1),
              FOREIGN KEY (goal_id, owner_id)  REFERENCES goals(id, owner_id)  ON DELETE CASCADE,
              FOREIGN KEY (habit_id, owner_id) REFERENCES habits(id, owner_id) ON DELETE CASCADE,
              FOREIGN KEY (task_id, owner_id)  REFERENCES tasks(id, owner_id)  ON DELETE CASCADE,
              UNIQUE NULLS NOT DISTINCT (goal_id, habit_id, task_id)
            );
            CREATE INDEX goal_links_habit_idx ON goal_links (habit_id) WHERE habit_id IS NOT NULL;
            CREATE INDEX goal_links_task_idx ON goal_links (task_id) WHERE task_id IS NOT NULL;
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TABLE IF EXISTS goal_links, goal_milestones, goals, event_exceptions, events, routine_blocks, tasks');
    }
};
