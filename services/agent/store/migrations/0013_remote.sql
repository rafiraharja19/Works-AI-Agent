-- Fase 10: akses jarak jauh. Perangkat berpasangan (token disimpan hanya sebagai hash) dan kode pairing sekali pakai.
CREATE TABLE remote_devices (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at   TEXT
);

-- kind = 'device' (perangkat web-remote) atau 'telegram' (mengizinkan satu ID Telegram lewat /pair KODE)
CREATE TABLE pairing_codes (
  code_hash  TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('device', 'telegram')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
