-- 15.7-b brankas: nilai terenkripsi dengan master key yang sama dengan rahasia (Windows Credential Manager), terikat satu domain.
-- Nilai tidak pernah dikembalikan lewat API dan tidak masuk prompt, log, atau audit.
CREATE TABLE vault_entries (
  name         TEXT PRIMARY KEY,
  domain       TEXT NOT NULL,
  ciphertext   TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  last_used_at TEXT
);
