-- 37.2: mesin CLI untuk chat. engine_id NULL = loop Works (ADR cli-di-chat, keputusan 2A dan 7).
ALTER TABLE conversations ADD COLUMN engine_id TEXT;
ALTER TABLE conversations ADD COLUMN engine_model TEXT;

CREATE TABLE conversation_engine_sessions (
    conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    engine          TEXT NOT NULL,
    session_id      TEXT NOT NULL,
    work_folder     TEXT,
    engine_version  TEXT,
    last_message_id TEXT,
    created_at      TEXT NOT NULL,
    last_used_at    TEXT NOT NULL,
    PRIMARY KEY (conversation_id, engine)
);
