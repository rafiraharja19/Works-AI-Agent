-- 14c-3 (AS-43, KI-2): satu baris per panggilan provider; satu-satunya sumber biaya. Hanya tabel baru, tanpa backfill.
CREATE TABLE usage_calls (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at         TEXT    NOT NULL,
  day                TEXT    NOT NULL,
  engine             TEXT    NOT NULL DEFAULT 'works' CHECK (engine IN ('works', 'claude_code', 'codex')),
  origin             TEXT    NOT NULL DEFAULT 'lainnya',
  run_id             TEXT,
  conversation_id    TEXT,
  turn_no            INTEGER,
  call_no            INTEGER,
  tool               TEXT,
  provider_id        TEXT,
  model_id           TEXT,
  turns              INTEGER NOT NULL DEFAULT 1,
  input_tokens       INTEGER,
  output_tokens      INTEGER,
  cached_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd           REAL
);
CREATE INDEX usage_calls_day_idx ON usage_calls (day);
CREATE INDEX usage_calls_conversation_idx ON usage_calls (conversation_id, turn_no);
CREATE INDEX usage_calls_run_idx ON usage_calls (run_id);
