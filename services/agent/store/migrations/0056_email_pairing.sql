-- Fase 19.8: kanal Email. Kode pairing boleh berjenis 'email' (pengirim mengetik kode di subjek/isi surat). SQLite tidak bisa mengubah CHECK, jadi tabel dibangun ulang dengan isi yang sama.
CREATE TABLE pairing_codes_new (
  code_hash  TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('device', 'telegram', 'email')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
INSERT INTO pairing_codes_new (code_hash, kind, created_at, expires_at, used_at) SELECT code_hash, kind, created_at, expires_at, used_at FROM pairing_codes;
DROP TABLE pairing_codes;
ALTER TABLE pairing_codes_new RENAME TO pairing_codes;
