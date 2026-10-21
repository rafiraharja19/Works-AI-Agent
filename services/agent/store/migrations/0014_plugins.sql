-- Fase 11: plugin sebagai paket (manifest + skill + konfigurasi MCP). Usulan menunggu persetujuan; isinya di <data>/plugins/.staging/<name>/
-- (belum aktif). Yang disetujui disalin ke <data>/plugins/<name>/ dan komponennya (skill, server MCP) dicatat agar dilepas bersama paketnya.
CREATE TABLE plugins (
  name              TEXT PRIMARY KEY,
  version           TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  license           TEXT,
  source            TEXT NOT NULL CHECK (source IN ('folder', 'zip', 'git')),
  origin            TEXT,
  content_hash      TEXT NOT NULL,
  components        TEXT NOT NULL DEFAULT '{}',    -- JSON: skills, mcp_servers, ignored, warnings
  installed_skills  TEXT NOT NULL DEFAULT '[]',
  installed_servers TEXT NOT NULL DEFAULT '[]',
  approved_at       TEXT NOT NULL
);

CREATE TABLE plugin_proposals (
  name         TEXT PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('new', 'update')),
  version      TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  license      TEXT,
  source       TEXT NOT NULL CHECK (source IN ('folder', 'zip', 'git')),
  origin       TEXT,
  content_hash TEXT NOT NULL,
  components   TEXT NOT NULL DEFAULT '{}',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
