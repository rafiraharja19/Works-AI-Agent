-- Fase 5 (subagent paralel): profil, pengaturan, dan riwayat. Semua dapat diubah pengguna lewat API/GUI; tidak ada nilai yang tertanam.
-- Nomor 0008 menyusul 0007 (tugas terjadwal); 0006 tetap disisakan untuk skill (Fase 7).

CREATE TABLE subagent_profiles (
  id               TEXT PRIMARY KEY CHECK (id GLOB '[a-z0-9]*' AND id NOT GLOB '*[^a-z0-9-]*' AND length(id) <= 32),
  name             TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  description      TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 300),
  instruction      TEXT NOT NULL CHECK (length(instruction) BETWEEN 1 AND 4000),
  model            TEXT,                                   -- NULL = model peran ``subagent`` (lalu ``light``) dari role_routes
  tools            TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tools) AND json_type(tools) = 'array'),
  skills           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(skills) AND json_type(skills) = 'array'),  -- terisi setelah Fase 7
  max_seconds      INTEGER NOT NULL DEFAULT 120 CHECK (max_seconds BETWEEN 10 AND 900),
  max_steps        INTEGER NOT NULL DEFAULT 6 CHECK (max_steps BETWEEN 1 AND 20),
  max_result_chars INTEGER NOT NULL DEFAULT 2000 CHECK (max_result_chars BETWEEN 200 AND 8000),
  builtin          INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0, 1)),   -- hanya penanda asal; tetap dapat diubah/dihapus
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

-- Pengaturan global (kunci/nilai JSON): enabled, max_parallel, max_per_task, max_items_per_call, default_profile, defaults_seeded.
CREATE TABLE subagent_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL CHECK (json_valid(value)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

-- Riwayat eksekusi subagent (pohon induk -> anak). Tanpa FK ke agent_tasks: log boleh hidup lebih lama dari tugas induknya.
CREATE TABLE subagent_runs (
  id             TEXT PRIMARY KEY,
  parent_task_id TEXT,
  conversation_id TEXT,
  profile_id     TEXT,
  profile_name   TEXT,
  instruction    TEXT NOT NULL,
  model          TEXT,
  status         TEXT NOT NULL DEFAULT 'running'
                 CHECK (status IN ('running', 'completed', 'failed', 'cancelled', 'budget_exceeded', 'needs_approval')),
  tools          TEXT NOT NULL DEFAULT '[]',
  result_text    TEXT,
  error          TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  finished_at    TEXT
);

CREATE INDEX subagent_runs_parent_idx ON subagent_runs (parent_task_id, created_at);
CREATE INDEX subagent_runs_created_idx ON subagent_runs (created_at);
