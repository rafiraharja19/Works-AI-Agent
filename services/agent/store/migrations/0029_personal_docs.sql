-- Fase 15.4-e: dokumen pribadi pengguna. about_me (model pengguna, USER.md) dan persona (gaya jawab, SOUL) disuntik ke prompt; tiap perubahan
-- disimpan sebagai versi (siapa, kapan) agar selisihnya bisa ditinjau dan dibatalkan.
CREATE TABLE personal_docs (
  key        TEXT PRIMARY KEY CHECK (key IN ('about_me', 'persona')),
  content    TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL CHECK (updated_by IN ('user', 'agent'))
);

CREATE TABLE personal_versions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  key             TEXT NOT NULL CHECK (key IN ('about_me', 'persona')),
  content         TEXT NOT NULL,
  changed_by      TEXT NOT NULL CHECK (changed_by IN ('user', 'agent')),
  changed_at      TEXT NOT NULL,
  conversation_id TEXT
);

CREATE INDEX personal_versions_key_idx ON personal_versions (key, id);
