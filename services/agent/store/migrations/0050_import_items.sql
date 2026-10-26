-- 15.8-e impor dari agent lain (OpenClaw, Hermes, Claude Code): antrean teks (About me, Persona, memori) yang menunggu persetujuan pemilik.
-- Skill memakai antrean katalog (catalog_items), bukan tabel ini.
CREATE TABLE import_items (
  id          TEXT PRIMARY KEY,
  agent       TEXT NOT NULL CHECK (agent IN ('openclaw', 'hermes', 'claude_code')),
  kind        TEXT NOT NULL CHECK (kind IN ('about_me', 'persona', 'memory')),
  source_file TEXT NOT NULL,
  title       TEXT NOT NULL,
  content     TEXT NOT NULL,
  digest      TEXT NOT NULL UNIQUE,
  status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'approved', 'rejected')),
  created_at  TEXT NOT NULL,
  decided_at  TEXT
);
CREATE INDEX idx_import_items_status ON import_items (status, created_at);
