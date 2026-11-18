-- 14c-5 (AS-41): checkpoint satu langkah tool yang galat (nama, argumen penuh tanpa secrets, tingkat, izin yang dipakai) agar Retry menjalankan ulang langkah yang sama. Retensi 7 hari.
CREATE TABLE tool_checkpoints (
  call_id         TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  tool            TEXT NOT NULL,
  args            TEXT NOT NULL CHECK (json_valid(args)),
  tier            TEXT NOT NULL,
  channel         TEXT NOT NULL DEFAULT 'desktop',
  permission      TEXT,
  tainted         TEXT,
  status          TEXT NOT NULL DEFAULT 'failed' CHECK (status IN ('failed', 'retrying', 'done')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX tool_checkpoints_conversation_idx ON tool_checkpoints (conversation_id);
CREATE INDEX tool_checkpoints_created_idx ON tool_checkpoints (created_at);
