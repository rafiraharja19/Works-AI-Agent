-- Fase 9.5: skill buatan agent lewat supervisor. Agent hanya menulis permintaan (tabel ini); supervisor yang mengevaluasi (gerbang + penilai)
-- lalu mengajukan ke antrean persetujuan pengguna. Hapus skill = soft delete yang bisa dibatalkan (tabel skill_deleted).
CREATE TABLE skill_requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('create', 'update', 'delete')),
  status        TEXT NOT NULL DEFAULT 'baru' CHECK (status IN ('baru', 'diproses', 'menunggu_penilai', 'menunggu_persetujuan', 'ditolak', 'selesai', 'gagal')),
  task_id       TEXT,
  reason        TEXT,
  folder        TEXT,                 -- <data>/skill-requests/<id>/ berisi calon folder skill (create/update)
  registry_version INTEGER,
  report        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(report)),
  attempts      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
CREATE INDEX skill_requests_status ON skill_requests (status, id);

-- Hapus lunak di tabel terpisah (bukan kolom baru di agent_skills) supaya migrasi ini tidak bergantung pada urutan 0006 (lihat test_integration_5_7).
CREATE TABLE skill_deleted (
  name       TEXT PRIMARY KEY,
  deleted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
