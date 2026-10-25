-- Fase 15.5-b: tujuan persisten per percakapan (`/goal`). Satu tujuan aktif per percakapan; ikut terhapus bersama percakapannya.
-- phase: working (giliran berjalan) -> judging (hakim menilai) -> continue (lanjut otomatis) | done | stopped (batas langkah/token) | paused
-- (hakim tidak tersedia) | waiting (agent menunggu jawaban pengguna).
CREATE TABLE conversation_goals (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  text            TEXT NOT NULL,
  phase           TEXT NOT NULL DEFAULT 'working' CHECK (phase IN ('working', 'judging', 'continue', 'waiting', 'done', 'stopped', 'paused')),
  steps           INTEGER NOT NULL DEFAULT 0,
  tokens          INTEGER NOT NULL DEFAULT 0,
  max_steps       INTEGER NOT NULL,
  max_tokens      INTEGER NOT NULL,
  reason          TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
