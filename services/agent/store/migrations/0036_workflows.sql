-- Fase 15.5-g: workflow yang bisa dilanjutkan. `workflows` = definisi buatan pengguna (langkah berurutan: agent atau persetujuan);
-- `workflow_runs` = satu eksekusi dengan SNAPSHOT definisi, posisi (current_step), dan hasil tiap langkah, disimpan setelah tiap perubahan
-- supaya restart tidak menghilangkan kemajuan. status: running | waiting (menunggu persetujuan) | paused (restart/perlu jawaban, bisa dilanjutkan)
-- | completed | failed | cancelled.
CREATE TABLE workflows (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  steps      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE workflow_runs (
  id              TEXT PRIMARY KEY,
  workflow_id     TEXT REFERENCES workflows (id) ON DELETE SET NULL,
  name            TEXT NOT NULL,
  steps           TEXT NOT NULL,
  input           TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'waiting', 'paused', 'completed', 'failed', 'cancelled')),
  current_step    INTEGER NOT NULL DEFAULT 0,
  results         TEXT NOT NULL DEFAULT '[]',
  conversation_id TEXT,
  error           TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  finished_at     TEXT
);

CREATE INDEX workflow_runs_created_idx ON workflow_runs (created_at);
