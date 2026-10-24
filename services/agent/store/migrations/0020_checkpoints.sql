-- Fase 15.1-d: checkpoint berkas tanpa git. Sebelum write_file/edit/apply_patch/run_shell berkas target disalin ke penyimpanan blob ber-hash
-- (files/checkpoints/<2 hex>/<sha256>); satu baris per berkas per tindakan. `existed` = 0 berarti berkas belum ada (rollback = hapus).
-- `blob_hash` kosong bila berkas ada tetapi tidak disalin (lebih besar dari kuota). Tanpa FK ke percakapan: checkpoint hidup sampai retensi (30 hari / 2 GB).
CREATE TABLE checkpoints (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  conversation_id TEXT,
  task_id         TEXT,
  channel         TEXT NOT NULL DEFAULT 'desktop',
  tool            TEXT NOT NULL,
  path            TEXT NOT NULL,
  existed         INTEGER NOT NULL CHECK (existed IN (0, 1)),
  blob_hash       TEXT,
  size            INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX checkpoints_created_idx ON checkpoints (created_at);
CREATE INDEX checkpoints_turn_idx ON checkpoints (conversation_id, created_at);
CREATE INDEX checkpoints_blob_idx ON checkpoints (blob_hash);
