-- Fase 34.1 (D-1, D-8, D-9): dukung kartu izin & pertanyaan terpisah untuk side chat tanpa menyentuh tabel messages induk,
-- dan catat side_chat_id/label pada checkpoints agar rollback tetap bertahan walau tab side chat dihapus (D-8).

ALTER TABLE pending_tool_calls RENAME TO old_pending_tool_calls;
CREATE TABLE pending_tool_calls (
  id               TEXT PRIMARY KEY,
  conversation_id  TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  side_chat_id     TEXT REFERENCES side_chats (id) ON DELETE CASCADE,
  tool_name        TEXT NOT NULL,
  state            TEXT NOT NULL,
  questions        TEXT,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running')),
  attempt_id       TEXT,
  lease_expires_at TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
INSERT INTO pending_tool_calls (
  id, conversation_id, side_chat_id, tool_name, state, questions, status, attempt_id, lease_expires_at, created_at, updated_at
) SELECT id, conversation_id, NULL, tool_name, state, questions, status, attempt_id, lease_expires_at, created_at, updated_at
  FROM old_pending_tool_calls;
DROP TABLE old_pending_tool_calls;
CREATE UNIQUE INDEX pending_tool_calls_main_uniq ON pending_tool_calls (conversation_id) WHERE side_chat_id IS NULL;
CREATE UNIQUE INDEX pending_tool_calls_side_uniq ON pending_tool_calls (side_chat_id) WHERE side_chat_id IS NOT NULL;
CREATE TRIGGER pending_tool_calls_updated_at AFTER UPDATE ON pending_tool_calls
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE pending_tool_calls SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE id = NEW.id;
END;

ALTER TABLE pending_tool_call_receipts RENAME TO old_pending_tool_call_receipts;
CREATE TABLE pending_tool_call_receipts (
  pending_id      TEXT NOT NULL,
  attempt_id      TEXT NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  message_id      TEXT REFERENCES messages (id) ON DELETE CASCADE,
  side_chat_id    TEXT REFERENCES side_chats (id) ON DELETE CASCADE,
  response        TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (pending_id, attempt_id),
  CHECK ((side_chat_id IS NULL AND message_id IS NOT NULL) OR (side_chat_id IS NOT NULL AND message_id IS NULL))
);
INSERT INTO pending_tool_call_receipts (
  pending_id, attempt_id, conversation_id, message_id, side_chat_id, response, created_at
) SELECT pending_id, attempt_id, conversation_id, message_id, NULL, response, created_at
  FROM old_pending_tool_call_receipts;
DROP TABLE old_pending_tool_call_receipts;
CREATE INDEX pending_tool_call_receipts_pending_idx ON pending_tool_call_receipts (pending_id, created_at DESC);

ALTER TABLE checkpoints ADD COLUMN side_chat_id TEXT;
ALTER TABLE checkpoints ADD COLUMN label TEXT;
CREATE INDEX checkpoints_side_idx ON checkpoints (side_chat_id, created_at);
