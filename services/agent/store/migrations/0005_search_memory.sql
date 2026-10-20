-- Fase 6: pencarian teks penuh (FTS5) dan memori agent.
-- Satu indeks ``messages_fts`` dipakai UI (pengganti RPC search_messages) DAN pencarian sesi lama oleh agent.

CREATE VIRTUAL TABLE messages_fts USING fts5(
  content,
  content = 'messages',
  content_rowid = 'rowid',
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER messages_fts_ai AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts (rowid, content) VALUES (new.rowid, new.content);
END;

CREATE TRIGGER messages_fts_ad AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
END;

CREATE TRIGGER messages_fts_au AFTER UPDATE OF content ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
  INSERT INTO messages_fts (rowid, content) VALUES (new.rowid, new.content);
END;

-- Indeks pesan yang sudah ada.
INSERT INTO messages_fts (messages_fts) VALUES ('rebuild');

-- Memori agent. Bisa dilihat dan dihapus pengguna kapan saja (hapus = baris, indeks teks, dan vektor hilang).
-- Vektor (``agent_memory_vec``, sqlite-vec) dibuat saat runtime bila ekstensi tersedia; pencarian jatuh ke FTS bila tidak.
CREATE TABLE agent_memories (
  id                     TEXT PRIMARY KEY,
  kind                   TEXT NOT NULL DEFAULT 'fact' CHECK (kind IN ('fact', 'episode', 'procedure', 'preference')),
  content                TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
  content_hash           TEXT NOT NULL UNIQUE,
  importance             INTEGER NOT NULL DEFAULT 3 CHECK (importance BETWEEN 1 AND 5),
  source                 TEXT NOT NULL DEFAULT 'agent' CHECK (source IN ('agent', 'user', 'extraction')),
  source_conversation_id TEXT,
  source_task_id         TEXT,
  embedded               INTEGER NOT NULL DEFAULT 0 CHECK (embedded IN (0, 1)),
  use_count              INTEGER NOT NULL DEFAULT 0,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  last_used_at           TEXT
);

CREATE INDEX agent_memories_created_idx ON agent_memories (created_at);

CREATE VIRTUAL TABLE agent_memories_fts USING fts5(
  content,
  content = 'agent_memories',
  content_rowid = 'rowid',
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER agent_memories_fts_ai AFTER INSERT ON agent_memories BEGIN
  INSERT INTO agent_memories_fts (rowid, content) VALUES (new.rowid, new.content);
END;

CREATE TRIGGER agent_memories_fts_ad AFTER DELETE ON agent_memories BEGIN
  INSERT INTO agent_memories_fts (agent_memories_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
END;

CREATE TRIGGER agent_memories_fts_au AFTER UPDATE OF content ON agent_memories BEGIN
  INSERT INTO agent_memories_fts (agent_memories_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
  INSERT INTO agent_memories_fts (rowid, content) VALUES (new.rowid, new.content);
END;
