-- Fase 15.4-b: usulan hasil tinjauan belajar latar. Hanya usulan; memori disimpan dan skill diminta setelah pengguna menyetujui.
CREATE TABLE learning_proposals (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  kind            TEXT NOT NULL CHECK (kind IN ('memory', 'skill')),
  trigger_kind    TEXT NOT NULL,
  payload         TEXT NOT NULL,
  conversation_id TEXT,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_at      TEXT,
  result          TEXT
);

CREATE INDEX learning_proposals_status_idx ON learning_proposals (status, id);
