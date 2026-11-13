-- 14b 11.1l: status 'waiting' (subagen menunggu hasil subagen lain) + kolom waiting_for_run_id.
-- SQLite tidak bisa mengubah CHECK, jadi subagent_runs dibangun ulang. subagent_run_events (FK ke subagent_runs) ikut dibangun ulang:
-- RENAME menulis ulang referensi anak ke tabel yang diganti nama, jadi anak harus diganti dulu agar tidak menunjuk tabel yang di-DROP.
DROP INDEX IF EXISTS subagent_run_events_run_idx;
DROP INDEX IF EXISTS subagent_runs_parent_idx;
DROP INDEX IF EXISTS subagent_runs_created_idx;
ALTER TABLE subagent_run_events RENAME TO subagent_run_events_v1;
ALTER TABLE subagent_runs RENAME TO subagent_runs_v1;

CREATE TABLE subagent_runs (
  id              TEXT PRIMARY KEY,
  parent_task_id  TEXT,
  conversation_id TEXT,
  profile_id      TEXT,
  profile_name    TEXT,
  instruction     TEXT NOT NULL,
  model           TEXT,
  status          TEXT NOT NULL DEFAULT 'running'
                  CHECK (status IN ('running', 'waiting', 'completed', 'failed', 'cancelled', 'budget_exceeded', 'needs_approval')),
  tools           TEXT NOT NULL DEFAULT '[]',
  result_text     TEXT,
  error           TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  finished_at     TEXT,
  tokens          INTEGER,
  seen_at         TEXT,
  waiting_for_run_id TEXT
);
INSERT INTO subagent_runs (id, parent_task_id, conversation_id, profile_id, profile_name, instruction, model, status, tools, result_text, error, created_at, finished_at, tokens, seen_at)
  SELECT id, parent_task_id, conversation_id, profile_id, profile_name, instruction, model, status, tools, result_text, error, created_at, finished_at, tokens, seen_at FROM subagent_runs_v1;
CREATE INDEX subagent_runs_parent_idx ON subagent_runs (parent_task_id, created_at);
CREATE INDEX subagent_runs_created_idx ON subagent_runs (created_at);

CREATE TABLE subagent_run_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id     TEXT NOT NULL REFERENCES subagent_runs (id) ON DELETE CASCADE,
  payload    TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
INSERT INTO subagent_run_events (id, run_id, payload, created_at) SELECT id, run_id, payload, created_at FROM subagent_run_events_v1;
CREATE INDEX subagent_run_events_run_idx ON subagent_run_events (run_id, id);

DROP TABLE subagent_run_events_v1;
DROP TABLE subagent_runs_v1;
