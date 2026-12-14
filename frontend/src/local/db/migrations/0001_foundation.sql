CREATE TABLE profile (
  id TEXT PRIMARY KEY CHECK (id = 'me'),
  display_name TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  locale TEXT NOT NULL,
  currency TEXT NOT NULL,
  week_start INTEGER NOT NULL,
  units TEXT NOT NULL,
  show_streaks INTEGER NOT NULL,
  visible_modules TEXT NOT NULL,
  version INTEGER NOT NULL,
  created_at TEXT,
  updated_at TEXT
) STRICT;

CREATE TABLE lock (
  id TEXT PRIMARY KEY CHECK (id = 'lock'),
  salt BLOB NOT NULL,
  iterations INTEGER NOT NULL,
  wrapped_key BLOB NOT NULL,
  wrap_iv BLOB NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
) STRICT;

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
