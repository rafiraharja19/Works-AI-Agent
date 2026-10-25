-- Fase 15.4-c: curator memori mingguan. state: active -> stale (14 hari tidak dipakai) -> archived (30 hari). Arsip tidak ikut pencarian dan
-- penyisipan otomatis; tidak ada yang dihapus. Setiap putaran menyimpan snapshot keadaan sebelumnya (curator_runs.snapshot) agar bisa dipulihkan.
ALTER TABLE agent_memories ADD COLUMN state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'stale', 'archived'));
ALTER TABLE agent_memories ADD COLUMN state_changed_at TEXT;

CREATE TABLE curator_runs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  manual         INTEGER NOT NULL DEFAULT 0,
  stale_count    INTEGER NOT NULL DEFAULT 0,
  archived_count INTEGER NOT NULL DEFAULT 0,
  merges_proposed INTEGER NOT NULL DEFAULT 0,
  snapshot       TEXT NOT NULL DEFAULT '[]',
  restored_at    TEXT
);

-- Usulan menggabungkan dua memori yang hampir sama; baru dijalankan setelah pengguna menyetujui. dropped menyimpan salinan memori yang dibuang.
CREATE TABLE curator_merges (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  run_id     INTEGER REFERENCES curator_runs (id) ON DELETE SET NULL,
  keep_id    TEXT NOT NULL,
  drop_id    TEXT NOT NULL,
  similarity REAL NOT NULL,
  keep_text  TEXT NOT NULL,
  drop_text  TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_at TEXT,
  dropped    TEXT,
  UNIQUE (keep_id, drop_id)
);
