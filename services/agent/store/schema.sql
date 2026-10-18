-- Skema dasar Works (versi 1). Diturunkan dari docs/reference (migrasi Postgres asal) tanpa
-- user_id, RLS, grant, bucket Storage, dan tabel khusus cloud (ai_usage, sweeper_leases, storage_cleanup_queue).
--
-- Konvensi SQLite:
--   * id          : uuid4 teks, dibuat Python (store.db.new_id).
--   * timestamp   : teks ISO-8601 UTC berformat tetap 'YYYY-MM-DDTHH:MM:SS.ffffff+00:00' agar urutan leksikal = urutan waktu.
--   * jsonb       : teks JSON (didekode store.db.rows sesuai JSON_COLUMNS).
--   * boolean     : INTEGER 0/1.
-- Perubahan berikutnya ditulis sebagai store/migrations/NNNN_nama.sql, bukan dengan mengubah file ini.

CREATE TABLE conversations (
  id              TEXT PRIMARY KEY,
  title           TEXT,
  archived        INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  pinned          INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  running_summary TEXT,
  summary_upto    TEXT,
  summary_leaf_id TEXT,
  active_leaf_id  TEXT,
  ai_status       TEXT NOT NULL DEFAULT 'idle' CHECK (ai_status IN ('idle', 'generating', 'awaiting_input')),
  unread          INTEGER NOT NULL DEFAULT 0 CHECK (unread IN (0, 1)),
  ai_status_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  last_message_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE INDEX conversations_updated_idx ON conversations (updated_at DESC);
CREATE INDEX conversations_generating_status_at_idx ON conversations (ai_status_at) WHERE ai_status = 'generating';

CREATE TABLE messages (
  id                        TEXT PRIMARY KEY,
  conversation_id           TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  parent_id                 TEXT,
  role                      TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content                   TEXT NOT NULL DEFAULT '',
  artifacts                 TEXT CHECK (artifacts IS NULL OR json_type(artifacts) = 'array'),
  segments                  TEXT CHECK (segments IS NULL OR json_type(segments) = 'array'),
  response_protocol_version INTEGER NOT NULL DEFAULT 1 CHECK (response_protocol_version >= 1),
  stages                    TEXT,
  sources                   TEXT,
  web_sources               TEXT,
  images                    TEXT,
  attachments               TEXT,
  image_url                 TEXT,
  model                     TEXT,
  route                     TEXT,
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  -- Target FK komposit: pesan dari percakapan lain tidak dapat menjadi induk.
  UNIQUE (id, conversation_id),
  -- NO ACTION (bukan CASCADE): cascade rekursif di SQLite dibatasi 1000 tingkat sehingga percakapan panjang gagal
  -- dihapus. Pesan hanya dihapus bersama percakapannya (satu DELETE yang menghapus seluruh set sekaligus).
  FOREIGN KEY (parent_id, conversation_id) REFERENCES messages (id, conversation_id)
);

CREATE INDEX messages_conversation_created_idx ON messages (conversation_id, created_at DESC);
CREATE INDEX messages_conversation_parent_created_idx ON messages (conversation_id, parent_id, created_at, id);

-- Daun aktif yang pesannya dihapus dikosongkan (setara ON DELETE SET NULL (active_leaf_id) di Postgres).
CREATE TRIGGER messages_clear_active_leaf AFTER DELETE ON messages
BEGIN
  UPDATE conversations SET active_leaf_id = NULL WHERE id = OLD.conversation_id AND active_leaf_id = OLD.id;
END;

-- updated_at: perubahan yang HANYA menyentuh ai_status/unread/ai_status_at tidak menggeser updated_at
-- (sidebar mengurutkan riwayat dengan updated_at). ai_status_at mengikuti perubahan status.
CREATE TRIGGER conversations_touch_row AFTER UPDATE ON conversations
BEGIN
  UPDATE conversations
     SET ai_status_at = CASE
           WHEN NEW.ai_status IS NOT OLD.ai_status AND NEW.ai_status_at IS OLD.ai_status_at
             THEN strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')
           ELSE NEW.ai_status_at END,
         updated_at = CASE
           WHEN NEW.title IS OLD.title AND NEW.archived IS OLD.archived AND NEW.pinned IS OLD.pinned
                AND NEW.running_summary IS OLD.running_summary AND NEW.summary_upto IS OLD.summary_upto
                AND NEW.summary_leaf_id IS OLD.summary_leaf_id AND NEW.active_leaf_id IS OLD.active_leaf_id
                AND NEW.last_message_at IS OLD.last_message_at AND NEW.created_at IS OLD.created_at
             THEN OLD.updated_at
           ELSE strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') END
   WHERE id = NEW.id;
END;

CREATE TABLE pending_tool_calls (
  id               TEXT PRIMARY KEY,
  conversation_id  TEXT NOT NULL UNIQUE REFERENCES conversations (id) ON DELETE CASCADE,
  tool_name        TEXT NOT NULL,
  state            TEXT NOT NULL,
  questions        TEXT,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running')),
  attempt_id       TEXT,
  lease_expires_at TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE TABLE pending_tool_call_receipts (
  pending_id      TEXT NOT NULL,
  attempt_id      TEXT NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  message_id      TEXT NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  response        TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (pending_id, attempt_id)
);

CREATE INDEX pending_tool_call_receipts_pending_idx ON pending_tool_call_receipts (pending_id, created_at DESC);

-- Metadata lampiran. Isi file ada di disk (WORKS_FILES_DIR/<storage_path>), bukan di DB.
CREATE TABLE chat_files (
  id                    TEXT PRIMARY KEY,
  conversation_id       TEXT REFERENCES conversations (id) ON DELETE SET NULL,
  message_id            TEXT REFERENCES messages (id) ON DELETE SET NULL,
  name                  TEXT NOT NULL,
  mime_type             TEXT,
  size                  INTEGER NOT NULL CHECK (size >= 0),
  content_hash          TEXT,
  storage_path          TEXT,
  status                TEXT NOT NULL DEFAULT 'stored' CHECK (status IN ('stored', 'expired', 'deleted')),
  digest                TEXT,
  gemini_uri            TEXT,
  gemini_uri_expires_at TEXT,
  expires_at            TEXT NOT NULL,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE INDEX chat_files_status_idx ON chat_files (status);
CREATE INDEX chat_files_conversation_idx ON chat_files (conversation_id);
CREATE INDEX chat_files_expiry_idx ON chat_files (expires_at) WHERE status = 'stored';
CREATE INDEX chat_files_hash_idx ON chat_files (content_hash) WHERE content_hash IS NOT NULL;

-- Menghapus percakapan menandai file-nya 'deleted' (blob dibersihkan terpisah).
CREATE TRIGGER conversations_mark_chat_files_deleted BEFORE DELETE ON conversations
BEGIN
  UPDATE chat_files SET status = 'deleted' WHERE conversation_id = OLD.id;
END;

CREATE TABLE account_preferences (
  id                     TEXT PRIMARY KEY,
  preference_key         TEXT NOT NULL UNIQUE CHECK (trim(preference_key) <> '' AND length(preference_key) <= 64),
  preference_value       TEXT NOT NULL CHECK (json_type(preference_value) = 'text'),
  source_conversation_id TEXT REFERENCES conversations (id) ON DELETE SET NULL,
  source_message_id      TEXT REFERENCES messages (id) ON DELETE SET NULL,
  version                INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE TABLE message_explain_notes (
  message_id TEXT PRIMARY KEY REFERENCES messages (id) ON DELETE CASCADE,
  notes      TEXT NOT NULL DEFAULT '[]' CHECK (json_type(notes) = 'array' AND length(notes) <= 65536),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE TABLE side_chats (
  id                TEXT PRIMARY KEY,
  conversation_id   TEXT NOT NULL UNIQUE REFERENCES conversations (id) ON DELETE CASCADE,
  anchor_message_id TEXT NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  messages          TEXT NOT NULL DEFAULT '[]' CHECK (json_type(messages) = 'array' AND length(messages) <= 524288),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE TABLE action_decisions (
  message_id TEXT NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  op_id      TEXT NOT NULL CHECK (length(op_id) BETWEEN 1 AND 64),
  decision   TEXT NOT NULL CHECK (decision IN ('approve', 'reject')),
  status     TEXT NOT NULL CHECK (status IN ('pending', 'applied', 'rejected', 'failed')),
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (message_id, op_id)
);

CREATE TABLE research_jobs (
  id                 TEXT PRIMARY KEY,
  conversation_id    TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  request_message_id TEXT,
  result_message_id  TEXT,
  idempotency_key    TEXT NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 1 AND 256),
  status             TEXT NOT NULL DEFAULT 'queued' CHECK (status IN (
                       'queued', 'planning', 'searching', 'reading', 'noting', 'reconciling',
                       'synthesizing', 'quality', 'persisting', 'done', 'failed', 'cancelled')),
  query              TEXT NOT NULL CHECK (length(trim(query)) BETWEEN 1 AND 12000),
  options            TEXT NOT NULL DEFAULT '{}',
  checkpoint         TEXT NOT NULL DEFAULT '{}',
  progress           TEXT NOT NULL DEFAULT '{}',
  error              TEXT,
  cancel_requested   INTEGER NOT NULL DEFAULT 0 CHECK (cancel_requested IN (0, 1)),
  attempt            INTEGER NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  fence              INTEGER NOT NULL DEFAULT 0 CHECK (fence >= 0),
  lease_owner        TEXT CHECK (lease_owner IS NULL OR length(lease_owner) BETWEEN 1 AND 128),
  lease_expires_at   TEXT,
  heartbeat_at       TEXT,
  budget             TEXT NOT NULL DEFAULT '{}',
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  completed_at       TEXT,
  FOREIGN KEY (request_message_id, conversation_id) REFERENCES messages (id, conversation_id) ON DELETE CASCADE,
  CHECK ((lease_owner IS NULL AND lease_expires_at IS NULL) OR (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)),
  CHECK (status NOT IN ('done', 'failed', 'cancelled') OR completed_at IS NOT NULL)
);

CREATE INDEX research_jobs_created_idx ON research_jobs (created_at DESC);
CREATE INDEX research_jobs_status_lease_idx ON research_jobs (status, lease_expires_at);

-- Hasil riset yang pesannya dihapus: result_message_id dikosongkan (ON DELETE SET NULL (result_message_id)).
CREATE TRIGGER messages_clear_research_result AFTER DELETE ON messages
BEGIN
  UPDATE research_jobs SET result_message_id = NULL WHERE result_message_id = OLD.id;
END;

CREATE TABLE personal_reminders (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  detail       TEXT,
  category     TEXT,
  due_at       TEXT,
  is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
  completed_at TEXT,
  priority     TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  recurrence   TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly')),
  tags         TEXT NOT NULL DEFAULT '[]',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE INDEX personal_reminders_due_idx ON personal_reminders (due_at);
CREATE INDEX personal_reminders_completed_idx ON personal_reminders (is_completed);

-- updated_at otomatis untuk tabel selain conversations (yang punya trigger sendiri di atas).
CREATE TRIGGER pending_tool_calls_updated_at AFTER UPDATE ON pending_tool_calls
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE pending_tool_calls SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE id = NEW.id;
END;

CREATE TRIGGER account_preferences_updated_at AFTER UPDATE ON account_preferences
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE account_preferences SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE id = NEW.id;
END;

CREATE TRIGGER side_chats_updated_at AFTER UPDATE ON side_chats
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE side_chats SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE id = NEW.id;
END;

CREATE TRIGGER action_decisions_updated_at AFTER UPDATE ON action_decisions
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE action_decisions SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')
   WHERE message_id = NEW.message_id AND op_id = NEW.op_id;
END;

CREATE TRIGGER research_jobs_updated_at AFTER UPDATE ON research_jobs
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE research_jobs SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE id = NEW.id;
END;

CREATE TRIGGER personal_reminders_updated_at AFTER UPDATE ON personal_reminders
  WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE personal_reminders SET updated_at = strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now') WHERE id = NEW.id;
END;
