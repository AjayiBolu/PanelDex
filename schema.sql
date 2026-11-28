-- Panel Dex database (SQLite).
-- server.py runs this file every time it starts. IF NOT EXISTS keeps existing data.

PRAGMA foreign_keys = ON;

-- One row per account. Passwords are never stored, only a salted PBKDF2 hash.
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,  -- "Alice" and "alice" are the same account
  password_hash TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- One row per signed-in browser. The cookie holds a random token;
-- only its SHA-256 hash is stored, so a copy of the database can't be used to sign in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT    PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remember_me INTEGER NOT NULL DEFAULT 0,               -- 1 = "Keep me signed in" was ticked
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(user_id);

-- One row per manga or manhwa entry (a "post"). Only its owner can change or delete it.
CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  type       TEXT    NOT NULL CHECK (type IN ('Manga', 'Manhwa')),
  author     TEXT    NOT NULL DEFAULT '',
  genre      TEXT    NOT NULL DEFAULT '',
  cover_url  TEXT    NOT NULL DEFAULT '',
  status     TEXT    NOT NULL CHECK (status IN ('Reading', 'Completed', 'Plan to read')),
  rating     INTEGER CHECK (rating BETWEEN 1 AND 5),       -- empty only for 'Plan to read'
  review     TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL,                             -- ISO 8601, e.g. 2026-11-28T15:04:05Z
  updated_at TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS posts_newest_first ON posts(created_at DESC);
