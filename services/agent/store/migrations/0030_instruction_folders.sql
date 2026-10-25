-- Fase 15.4-f: folder diizinkan yang AGENTS.md / CLAUDE.md-nya boleh masuk prompt. Pilihan pengguna per folder (mati bawaan); hanya folder yang
-- masih ada di allowed_folders yang berlaku, jadi mencabut izin folder otomatis mematikannya.
CREATE TABLE instruction_folders (
  path       TEXT PRIMARY KEY,
  enabled_at TEXT NOT NULL
);
