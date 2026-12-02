CREATE TABLE IF NOT EXISTS votes (
  name_key   TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  choices    TEXT NOT NULL,
  comment    TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
