-- Fase 3: Run Manager. Tugas agent berjalan lepas dari koneksi HTTP dan menulis event ke log; klien berlangganan log itu.
-- ``agent_events.frame`` menyimpan frame SSE utuh (``data: {...}\n\n``) apa adanya, ``seq`` naik 1.. per tugas
-- dan dipakai sebagai ``id:`` SSE (``Last-Event-ID``). Obrolan incognito/side chat tidak pernah ditulis ke sini.

CREATE TABLE agent_tasks (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('chat', 'resume')),
  conversation_id TEXT,                     -- tanpa FK: log tugas boleh hidup lebih lama dari percakapannya (dibuang oleh retensi)
  channel         TEXT NOT NULL DEFAULT 'desktop',
  status          TEXT NOT NULL DEFAULT 'running'
                  CHECK (status IN ('running', 'completed', 'failed', 'cancelled', 'interrupted', 'budget_exceeded')),
  error           TEXT,
  last_seq        INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  finished_at     TEXT
);

CREATE INDEX agent_tasks_status_idx ON agent_tasks (status, created_at);
CREATE INDEX agent_tasks_conversation_idx ON agent_tasks (conversation_id, created_at);

CREATE TABLE agent_events (
  task_id    TEXT NOT NULL REFERENCES agent_tasks (id) ON DELETE CASCADE,
  seq        INTEGER NOT NULL CHECK (seq >= 1),
  frame      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (task_id, seq)
) WITHOUT ROWID;
