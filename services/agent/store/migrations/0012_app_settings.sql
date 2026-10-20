-- Fase 8-API-2: pengaturan aplikasi umum (nilai JSON), mis. anggaran token per tugas
CREATE TABLE app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL CHECK (json_valid(value)),
  updated_at TEXT NOT NULL
);
