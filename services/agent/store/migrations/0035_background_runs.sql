-- Fase 15.5-f: tugas latar (`/bg` dan `delegate` async). Satu baris per tugas; hasilnya ada di percakapannya sendiri (conversation_id) dan di Inbox
-- sampai ditandai dibaca. kind: bg (sesi agent penuh di percakapan baru) | delegate (subagent berjalan paralel di latar, hasil jadi percakapan baru).
CREATE TABLE background_runs (
  id                     TEXT PRIMARY KEY,
  kind                   TEXT NOT NULL CHECK (kind IN ('bg', 'delegate')),
  title                  TEXT NOT NULL,
  instruction            TEXT NOT NULL,
  source_conversation_id TEXT,
  conversation_id        TEXT,
  task_id                TEXT,
  status                 TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed', 'needs_approval', 'cancelled')),
  error                  TEXT,
  created_at             TEXT NOT NULL,
  finished_at            TEXT,
  seen_at                TEXT
);

CREATE INDEX background_runs_created_idx ON background_runs (created_at);
