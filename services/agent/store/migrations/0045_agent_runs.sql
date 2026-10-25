-- 15.12-c: delegasi ke agent coding eksternal. Satu baris per tugas: agent, repo, worktree (id, jalur, cabang, commit dasar), hash prompt (isi prompt penuh
-- TIDAK disimpan; ``title`` = ringkasan satu baris yang sudah disamarkan), status memakai kamus 15.11, hasil (ringkasan, kode keluar, biaya).
-- status: running -> completed | failed | cancelled; ``interrupted`` = backend mati saat berjalan (worktree dibiarkan agar hasil sebagian bisa ditinjau).
-- ``seen_at`` = kapan pemilik melihat hasilnya (feed Activity).
CREATE TABLE agent_runs (
  id              TEXT PRIMARY KEY,
  agent           TEXT NOT NULL CHECK (agent IN ('claude')),
  conversation_id TEXT,
  repo            TEXT NOT NULL,
  worktree_id     TEXT NOT NULL,
  worktree_path   TEXT NOT NULL,
  branch          TEXT NOT NULL,
  base_commit     TEXT NOT NULL,
  prompt_hash     TEXT NOT NULL,
  title           TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed', 'cancelled', 'interrupted')),
  process_id      TEXT,
  summary         TEXT NOT NULL DEFAULT '',
  error           TEXT,
  error_kind      TEXT,
  exit_code       INTEGER,
  cost_usd        REAL,
  created_at      TEXT NOT NULL,
  finished_at     TEXT,
  seen_at         TEXT
);

CREATE INDEX agent_runs_created_idx ON agent_runs (created_at);
CREATE INDEX agent_runs_status_idx ON agent_runs (status);
