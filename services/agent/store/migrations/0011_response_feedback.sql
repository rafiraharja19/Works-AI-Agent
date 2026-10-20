-- Fase 8-API-1: umpan balik jawaban (suka/tidak suka + komentar), satu baris per pesan
CREATE TABLE ai_response_feedback (
  message_id TEXT PRIMARY KEY REFERENCES messages (id) ON DELETE CASCADE,
  feedback   TEXT NOT NULL CHECK (feedback IN ('like', 'dislike')),
  comment    TEXT CHECK (comment IS NULL OR length(comment) <= 4000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE TRIGGER ai_response_feedback_updated_at AFTER UPDATE ON ai_response_feedback
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE ai_response_feedback SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE message_id = NEW.message_id;
END;
