-- 14b.B3: data baru untuk rombakan GUI. (b) side chat banyak per percakapan, (c) chapter, (e) ikon/tint profil subagen, (g) pemakaian per pesan.

-- B3b: `side_chats` sebelumnya satu pin per percakapan (UNIQUE conversation_id). Dibangun ulang tanpa UNIQUE; pin lama menjadi tab pertama (position 0).
ALTER TABLE side_chats RENAME TO pin_lama_sc;
CREATE TABLE side_chats (
  id                TEXT PRIMARY KEY,
  conversation_id   TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  anchor_message_id TEXT NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  messages          TEXT NOT NULL DEFAULT '[]' CHECK (json_type(messages) = 'array' AND length(messages) <= 524288),
  title             TEXT CHECK (title IS NULL OR length(title) <= 120),
  position          INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
INSERT INTO side_chats (id, conversation_id, anchor_message_id, messages, position, created_at, updated_at)
  SELECT id, conversation_id, anchor_message_id, messages, 0, created_at, updated_at FROM pin_lama_sc;
DROP TABLE pin_lama_sc;
CREATE INDEX side_chats_conversation_idx ON side_chats (conversation_id, position, created_at);
CREATE TRIGGER side_chats_updated_at AFTER UPDATE ON side_chats
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE side_chats SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE id = NEW.id;
END;

-- B3c: chapter = penanda judul pada sebuah pesan (jawaban asisten). Ikut terhapus bersama pesannya.
CREATE TABLE conversation_chapters (
  message_id      TEXT PRIMARY KEY REFERENCES messages (id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
CREATE INDEX conversation_chapters_conversation_idx ON conversation_chapters (conversation_id, created_at);

-- B3e: identitas visual profil subagen. `icon` = nama ikon dari daftar tetap, `tint` = salah satu dari lima token semantik.
ALTER TABLE subagent_profiles ADD COLUMN icon TEXT NOT NULL DEFAULT 'bot';
ALTER TABLE subagent_profiles ADD COLUMN tint TEXT NOT NULL DEFAULT 'neutral' CHECK (tint IN ('blue', 'green', 'amber', 'violet', 'neutral'));
UPDATE subagent_profiles SET icon = 'search', tint = 'blue' WHERE id = 'peneliti';
UPDATE subagent_profiles SET icon = 'file-text', tint = 'green' WHERE id = 'peringkas';

-- B3g: pemakaian dan hasil akhir per pesan asisten (dari telemetri giliran saat disimpan). NULL = tidak dilaporkan / pesan lama.
ALTER TABLE messages ADD COLUMN input_tokens INTEGER;
ALTER TABLE messages ADD COLUMN output_tokens INTEGER;
ALTER TABLE messages ADD COLUMN cost_usd REAL;
ALTER TABLE messages ADD COLUMN fallback_from TEXT;
ALTER TABLE messages ADD COLUMN duration_ms INTEGER;
ALTER TABLE messages ADD COLUMN final_status TEXT CHECK (final_status IS NULL OR final_status IN ('done', 'stopped', 'failed', 'timeout'));
ALTER TABLE messages ADD COLUMN error_code TEXT;
