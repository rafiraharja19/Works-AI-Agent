-- Fase 4: izin folder, log audit append-only, dan registri server MCP.

-- Folder yang boleh disentuh tool file/shell. ``path`` absolut dan sudah dinormalkan (realpath + normcase).
CREATE TABLE allowed_folders (
  id         TEXT PRIMARY KEY,
  path       TEXT NOT NULL UNIQUE,
  access     TEXT NOT NULL CHECK (access IN ('read', 'readwrite')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

-- Log audit: setiap panggilan tool berisiko dan setiap keputusan persetujuan. Hanya bisa ditambah (trigger menolak ubah/hapus).
-- ``summary`` ringkas dan tanpa isi file atau rahasia.
CREATE TABLE audit_log (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  channel         TEXT NOT NULL DEFAULT 'desktop',
  task_id         TEXT,
  conversation_id TEXT,
  actor           TEXT NOT NULL DEFAULT 'agent' CHECK (actor IN ('agent', 'user', 'system')),
  tool            TEXT NOT NULL,
  tier            TEXT NOT NULL CHECK (tier IN ('read', 'write', 'exec', 'network', 'admin')),
  decision        TEXT NOT NULL CHECK (decision IN ('allowed', 'asked', 'approved', 'denied', 'blocked', 'executed', 'failed')),
  summary         TEXT,
  detail          TEXT
);

CREATE INDEX audit_log_created_idx ON audit_log (created_at);
CREATE INDEX audit_log_task_idx ON audit_log (task_id);

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log hanya dapat ditambah'); END;

CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log hanya dapat ditambah'); END;

-- Server MCP. Server stdio = eksekusi kode lokal, jadi baru dijalankan setelah ``status = 'approved'``.
-- ``env_refs``: JSON {NAMA_ENV: "env:NAMA_SUMBER"}; nilai rahasia tidak disimpan di sini.
CREATE TABLE mcp_servers (
  id          TEXT PRIMARY KEY CHECK (id GLOB '[a-z0-9]*' AND id NOT GLOB '*[^a-z0-9-]*'),
  transport   TEXT NOT NULL CHECK (transport IN ('stdio', 'http')),
  command     TEXT,
  args        TEXT NOT NULL DEFAULT '[]',
  cwd         TEXT,
  url         TEXT,
  env_refs    TEXT NOT NULL DEFAULT '{}',
  trust       TEXT NOT NULL DEFAULT 'ask' CHECK (trust IN ('read', 'ask')),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'disabled')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  approved_at TEXT,
  CHECK ((transport = 'stdio' AND command IS NOT NULL) OR (transport = 'http' AND url IS NOT NULL))
);
