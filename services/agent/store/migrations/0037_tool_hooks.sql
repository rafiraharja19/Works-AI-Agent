-- Fase 15.5-h: hooks pre/post tool. Skrip lokal yang DIDAFTARKAN DAN DISETUJUI pemilik lewat UI; mati bawaan (hook baru belum disetujui/mati).
-- script_hashes = {path: sha256} berkas skrip saat disetujui; skrip yang berubah sesudahnya tidak dijalankan sampai disetujui lagi.
CREATE TABLE tool_hooks (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  event         TEXT NOT NULL CHECK (event IN ('pre_tool', 'post_tool')),
  tools         TEXT NOT NULL DEFAULT '["*"]',
  argv          TEXT NOT NULL,
  timeout       INTEGER NOT NULL DEFAULT 5,
  enabled       INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  script_hashes TEXT NOT NULL DEFAULT '{}',
  approved_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
