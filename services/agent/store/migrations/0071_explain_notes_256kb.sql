-- 7.9b-1: catatan Explain punya versi (maks 5 per catatan) dan sampai 20 catatan per jawaban; batas kolom notes naik dari 64 KB ke 256 KB.
-- SQLite tidak bisa mengubah CHECK, jadi tabel dibangun ulang dengan isi yang sama (tabel lama diganti nama dulu agar tidak ada DROP TABLE atas tabel v1).
ALTER TABLE message_explain_notes RENAME TO explain_notes_v1;
CREATE TABLE message_explain_notes (
  message_id TEXT PRIMARY KEY REFERENCES messages (id) ON DELETE CASCADE,
  notes      TEXT NOT NULL DEFAULT '[]' CHECK (json_type(notes) = 'array' AND length(notes) <= 262144),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
INSERT INTO message_explain_notes (message_id, notes, created_at) SELECT message_id, notes, created_at FROM explain_notes_v1;
DROP TABLE explain_notes_v1;
