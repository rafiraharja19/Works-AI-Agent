-- Fase 35.5b (ADR §18, O-35-2): papan Item per Team dan antrean tindak lanjut per percakapan Bot.
CREATE TABLE bot_items (
  id              TEXT PRIMARY KEY,
  team_id         TEXT NOT NULL REFERENCES bot_teams (id) ON DELETE CASCADE,
  bot_id          TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  status          TEXT NOT NULL CHECK (status IN ('needs_you', 'working', 'done', 'stale')),
  question_json   TEXT CHECK (question_json IS NULL OR json_valid(question_json)),
  links_json      TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(links_json)),
  stale_at        TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX bot_items_team_idx ON bot_items (team_id, status, updated_at DESC);
CREATE INDEX bot_items_bot_idx ON bot_items (bot_id, status);

CREATE TABLE bot_item_queue (
  id              TEXT PRIMARY KEY,
  bot_id          TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  content         TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 8000),
  position        INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'held')),
  created_at      TEXT NOT NULL
);
CREATE INDEX bot_item_queue_conversation_idx ON bot_item_queue (conversation_id, position);
