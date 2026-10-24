-- Fase 15.1-f: aturan regex izinkan/tolak untuk persetujuan tool (pane Settings > Approvals & safety). Blocklist keras ada di kode (approval_policy.py), bukan di tabel ini.
-- tool: `run_shell` (dicocokkan ke perintah), `file` (write_file/edit/apply_patch, dicocokkan ke path), `mcp_call` (dicocokkan ke `server:tool`).
CREATE TABLE approval_rules (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  action     TEXT NOT NULL CHECK (action IN ('allow', 'deny')),
  tool       TEXT NOT NULL CHECK (tool IN ('run_shell', 'file', 'mcp_call')),
  pattern    TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  enabled    INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1))
);
CREATE INDEX approval_rules_tool_idx ON approval_rules (tool, enabled);
