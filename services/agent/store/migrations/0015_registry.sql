-- Fase 9.2: registry supervisor (versi, hash, manifest, status, riwayat tes) dan pemakaian penilai. Hanya kode supervisor/pengguna yang menulis;
-- agent tidak punya jalur ke tabel ini. Kandidat yang gagal atau ditolak tidak terlihat oleh agent (hanya status 'aktif' yang terlihat).
CREATE TABLE registry_items (
  name       TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('skill', 'tool')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE TABLE registry_versions (
  name         TEXT NOT NULL REFERENCES registry_items (name) ON DELETE CASCADE,
  version      INTEGER NOT NULL CHECK (version >= 1),
  content_hash TEXT NOT NULL,
  manifest     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(manifest)),
  status       TEXT NOT NULL CHECK (status IN ('kandidat', 'aktif', 'diganti', 'ditarik', 'ditolak')),
  tests        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tests)),
  proposed_by  TEXT NOT NULL DEFAULT 'agent' CHECK (proposed_by IN ('agent', 'user', 'system')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  decided_at   TEXT,
  PRIMARY KEY (name, version)
);
CREATE UNIQUE INDEX registry_one_active ON registry_versions (name) WHERE status = 'aktif';

-- Pemakaian penilai Claude Code: dasar batas harian dan jeda saat batas paket tercapai.
CREATE TABLE judge_usage (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  kind       TEXT NOT NULL CHECK (kind IN ('judge', 'plan_limit')),
  verdict    TEXT,
  ok         INTEGER NOT NULL DEFAULT 0 CHECK (ok IN (0, 1)),
  cost_usd   REAL NOT NULL DEFAULT 0,
  duration_s REAL NOT NULL DEFAULT 0,
  detail     TEXT
);
CREATE INDEX judge_usage_created ON judge_usage (created_at);
