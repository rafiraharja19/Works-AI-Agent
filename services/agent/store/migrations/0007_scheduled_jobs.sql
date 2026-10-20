-- Fase 5: tugas terjadwal (pengguna mengatur sendiri, tidak ada yang tertanam di kode), riwayat eksekusi, dan notifikasi.
-- Nomor 0007 (bukan 0006) disisakan agar tidak bentrok dengan migrasi skill di Fase 7.

CREATE TABLE scheduled_jobs (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  instruction   TEXT NOT NULL CHECK (length(instruction) BETWEEN 1 AND 8000),
  schedule_kind TEXT NOT NULL CHECK (schedule_kind IN ('once', 'interval', 'daily', 'weekly', 'cron')),
  schedule_spec TEXT NOT NULL CHECK (json_valid(schedule_spec)),
  -- active = dijalankan sesuai jadwal; paused = ditahan pengguna; done = tugas sekali yang sudah berjalan.
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done')),
  -- Jadwal yang terlewat (laptop mati/tidur): skip = lewati; run_once = jalankan satu kali begitu aplikasi hidup.
  catch_up      TEXT NOT NULL DEFAULT 'run_once' CHECK (catch_up IN ('skip', 'run_once')),
  max_seconds   INTEGER NOT NULL DEFAULT 600 CHECK (max_seconds BETWEEN 10 AND 3600),
  max_steps     INTEGER NOT NULL DEFAULT 4 CHECK (max_steps BETWEEN 1 AND 50),
  -- {"channels": ["history", "desktop"], "on": ["completed", "failed", "needs_approval", "missed"]}
  notify        TEXT NOT NULL DEFAULT '{"channels":["history"],"on":["completed","failed","needs_approval"]}' CHECK (json_valid(notify)),
  next_run_at   TEXT,
  last_run_at   TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE INDEX scheduled_jobs_due_idx ON scheduled_jobs (status, next_run_at);

CREATE TABLE job_runs (
  id            TEXT PRIMARY KEY,
  job_id        TEXT NOT NULL REFERENCES scheduled_jobs (id) ON DELETE CASCADE,
  scheduled_for TEXT,
  started_at    TEXT,
  finished_at   TEXT,
  trigger       TEXT NOT NULL DEFAULT 'schedule' CHECK (trigger IN ('schedule', 'manual', 'catch_up')),
  status        TEXT NOT NULL DEFAULT 'running'
                CHECK (status IN ('running', 'completed', 'failed', 'cancelled', 'budget_exceeded', 'needs_approval', 'skipped', 'interrupted')),
  task_id       TEXT,
  conversation_id TEXT,
  result_text   TEXT,
  error         TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE INDEX job_runs_job_idx ON job_runs (job_id, created_at);
CREATE INDEX job_runs_status_idx ON job_runs (status);

-- Satu baris per (notifikasi, kanal tujuan). ``history`` = daftar di aplikasi; ``desktop`` = dikirim ke pelanggan stream untuk notifikasi OS;
-- kanal lain (mis. telegram, Fase 10) mengambil baris ``delivered_at IS NULL`` miliknya.
CREATE TABLE notifications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  job_id       TEXT,
  run_id       TEXT,
  event        TEXT NOT NULL,
  channel      TEXT NOT NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL DEFAULT '',
  delivered_at TEXT,
  read_at      TEXT
);

CREATE INDEX notifications_channel_idx ON notifications (channel, delivered_at);
CREATE INDEX notifications_created_idx ON notifications (created_at);
