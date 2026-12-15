-- Fase 34.2 (KS-2, KS-3, D-2, D-6, D-7, D-12): usulan send_to_main + antrean, kartu "From side chat", keputusan ActionArtifact side chat.
ALTER TABLE messages ADD COLUMN side_card TEXT CHECK (side_card IS NULL OR json_valid(side_card));

CREATE TABLE side_proposals (
  id              TEXT PRIMARY KEY,
  side_chat_id    TEXT NOT NULL REFERENCES side_chats (id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  content         TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 8000),
  files           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(files)),
  files_more      INTEGER NOT NULL DEFAULT 0 CHECK (files_more >= 0),
  source_kind     TEXT,
  origin          TEXT NOT NULL DEFAULT 'tool' CHECK (origin IN ('tool', 'manual')),
  status          TEXT NOT NULL CHECK (status IN ('proposed', 'queued', 'sent', 'declined')),
  message_id      TEXT,
  created_at      TEXT NOT NULL,
  queued_at       TEXT,
  decided_at      TEXT
);
CREATE INDEX side_proposals_conv_status_idx ON side_proposals (conversation_id, status, queued_at);
CREATE INDEX side_proposals_tab_idx ON side_proposals (side_chat_id, status);

CREATE TABLE side_action_decisions (
  side_chat_id TEXT NOT NULL REFERENCES side_chats (id) ON DELETE CASCADE,
  message_id   TEXT NOT NULL CHECK (length(message_id) BETWEEN 1 AND 64),
  op_id        TEXT NOT NULL CHECK (length(op_id) BETWEEN 1 AND 64),
  decision     TEXT NOT NULL CHECK (decision IN ('approve', 'reject')),
  status       TEXT NOT NULL CHECK (status IN ('pending', 'applied', 'rejected', 'failed')),
  detail       TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (side_chat_id, message_id, op_id)
);
