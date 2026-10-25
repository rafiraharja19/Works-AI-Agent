-- Fase 15.5-e: webhook masuk. Satu baris per hook; token hanya disimpan sebagai hash (nilai asli ditampilkan sekali saat dibuat/diputar).
CREATE TABLE webhooks (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  instruction       TEXT NOT NULL,
  token_hash        TEXT NOT NULL,
  enabled           INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  last_triggered_at TEXT,
  last_status       TEXT,
  trigger_count     INTEGER NOT NULL DEFAULT 0
);
