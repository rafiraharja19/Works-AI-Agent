-- Fase 8c-0: rahasia (API key) terenkripsi; master key hanya di Windows Credential Manager, tidak ikut backup
CREATE TABLE secrets (
  name       TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  last4      TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
