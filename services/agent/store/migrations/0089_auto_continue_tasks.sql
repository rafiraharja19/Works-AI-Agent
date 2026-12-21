-- 31b.6: penjadwalan auto-continue setelah kuota pulih (maks 24 jam).
-- UNIQUE partial index menjamin paling banyak 1 tugas pending/running per percakapan (anti-duplikat).
CREATE TABLE auto_continue_tasks (
  id                TEXT PRIMARY KEY,
  conversation_id   TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_message_id   TEXT NOT NULL,
  expected_leaf_id  TEXT NOT NULL,
  mode              TEXT NOT NULL CHECK (mode IN ('retry_turn', 'resume_loop')),
  resume_state_json TEXT CHECK (resume_state_json IS NULL OR (json_valid(resume_state_json) AND length(resume_state_json) <= 524288)),
  provider_id       TEXT NOT NULL,
  model_id          TEXT NOT NULL,
  reason            TEXT NOT NULL DEFAULT 'quota' CHECK (reason IN ('quota')),
  attempt           INTEGER NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 5),
  status            TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'running', 'completed', 'cancelled', 'superseded', 'failed', 'expired')),
  resume_at         TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  started_at        TEXT,
  finished_at       TEXT,
  run_id            TEXT,
  error_code        TEXT
);

CREATE UNIQUE INDEX auto_continue_one_active_per_conv
  ON auto_continue_tasks (conversation_id)
  WHERE status IN ('pending', 'running');

CREATE INDEX auto_continue_due_idx ON auto_continue_tasks (status, resume_at);
