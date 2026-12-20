-- Fase 35.1 (ADR §18.4, O-35-2, O-35-5): tabel Tim Bot & Bot (bot_teams, bot_team_docs, bots, bot_docs, bot_doc_revisions,
-- bot_proposals), penambahan team_id/bot_id ke tabel eksisting tanpa menggeser conversations.updated_at, dan seed atomik
-- Tim bawaan 'umum' ('General') + Boss General. Nomor 0086 dipilih agar slot 0085 tetap bebas untuk Fase 31b paralel.

-- 1) Tim Bot (wadah konfigurasi, pewarisan, budget, kanal, catatan tim)
CREATE TABLE bot_teams (
  id                  TEXT PRIMARY KEY CHECK (id GLOB '[a-z0-9]*' AND id NOT GLOB '*[^a-z0-9-]*' AND length(id) <= 48),
  slug                TEXT NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*' AND length(slug) <= 32),
  name                TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  description         TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  color_from          TEXT NOT NULL DEFAULT '#636366',
  color_to            TEXT NOT NULL DEFAULT '#aeaeb2',
  avatar_kind         TEXT NOT NULL DEFAULT 'initials' CHECK (avatar_kind IN ('initials', 'preset', 'image', 'animation')),
  avatar_ref          TEXT,
  avatar_poster_ref   TEXT,
  avatar_mime         TEXT,
  avatar_meta         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(avatar_meta)),
  pinned              INTEGER NOT NULL DEFAULT 1 CHECK (pinned IN (0, 1)),
  sidebar_order       INTEGER NOT NULL DEFAULT 0,
  is_default          INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  archived            INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  default_engine      TEXT NOT NULL DEFAULT 'works',
  default_model       TEXT,
  default_style       TEXT NOT NULL DEFAULT 'balanced' CHECK (default_style IN ('short', 'balanced', 'detailed')),
  default_work_mode   TEXT NOT NULL DEFAULT 'manual' CHECK (default_work_mode IN ('manual', 'plan', 'auto', 'full_access')),
  allowed_folders     TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_folders) AND json_type(allowed_folders) = 'array'),
  allowed_tools       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_tools) AND json_type(allowed_tools) = 'array'),
  allowed_skills      TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_skills) AND json_type(allowed_skills) = 'array'),
  allowed_mcp         TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_mcp) AND json_type(allowed_mcp) = 'array'),
  max_usd_per_month   REAL CHECK (max_usd_per_month IS NULL OR max_usd_per_month > 0),
  muted               INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
  quiet_hours         TEXT CHECK (quiet_hours IS NULL OR json_valid(quiet_hours)),
  channel_routes      TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(channel_routes)),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  CHECK (avatar_kind != 'animation' OR avatar_poster_ref IS NOT NULL)
);
CREATE UNIQUE INDEX bot_teams_single_default_uniq ON bot_teams (is_default) WHERE is_default = 1;
CREATE INDEX bot_teams_sidebar_idx ON bot_teams (archived, pinned DESC, sidebar_order, created_at);

CREATE TRIGGER bot_teams_protect_default_delete BEFORE DELETE ON bot_teams
WHEN OLD.is_default = 1
BEGIN
  SELECT RAISE(ABORT, 'default_team_protected');
END;

CREATE TRIGGER bot_teams_protect_default_update BEFORE UPDATE ON bot_teams
WHEN OLD.is_default = 1 AND (NEW.is_default != 1 OR NEW.archived != 0)
BEGIN
  SELECT RAISE(ABORT, 'default_team_protected');
END;

-- 2) Catatan bersama per Team (Lapis 2 memori, TB-3)
CREATE TABLE bot_team_docs (
  team_id    TEXT NOT NULL REFERENCES bot_teams (id) ON DELETE CASCADE,
  doc_kind   TEXT NOT NULL CHECK (doc_kind IN ('notes')),
  content    TEXT NOT NULL DEFAULT '' CHECK (length(content) <= 32768),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (team_id, doc_kind)
);

-- 3) Profil Bot (milik tepat 1 Team; kolom *_override NULL = inherited dari Team)
CREATE TABLE bots (
  id                         TEXT PRIMARY KEY,
  team_id                    TEXT NOT NULL REFERENCES bot_teams (id) ON DELETE RESTRICT,
  slug                       TEXT NOT NULL CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*' AND length(slug) <= 32),
  name                       TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  role_tag                   TEXT NOT NULL DEFAULT 'umum' CHECK (length(role_tag) <= 40),
  description                TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  is_boss                    INTEGER NOT NULL DEFAULT 0 CHECK (is_boss IN (0, 1)),
  archived                   INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  color_from                 TEXT NOT NULL DEFAULT '#636366',
  color_to                   TEXT NOT NULL DEFAULT '#aeaeb2',
  avatar_kind                TEXT NOT NULL DEFAULT 'initials' CHECK (avatar_kind IN ('initials', 'preset', 'image', 'animation')),
  avatar_ref                 TEXT,
  avatar_poster_ref          TEXT,
  avatar_mime                TEXT,
  avatar_meta                TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(avatar_meta)),
  -- Kunci keamanan KP-6: tidak mewarisi seluruh tool/skill/MCP global secara diam-diam
  inherit_global             INTEGER NOT NULL DEFAULT 0 CHECK (inherit_global = 0),
  engine_override            TEXT,
  model_override             TEXT,
  style_override             TEXT CHECK (style_override IS NULL OR style_override IN ('short', 'balanced', 'detailed')),
  work_mode_override         TEXT CHECK (work_mode_override IS NULL OR work_mode_override IN ('manual', 'plan', 'auto', 'full_access')),
  allowed_folders_override   TEXT CHECK (allowed_folders_override IS NULL OR (json_valid(allowed_folders_override) AND json_type(allowed_folders_override) = 'array')),
  allowed_tools_override     TEXT CHECK (allowed_tools_override IS NULL OR (json_valid(allowed_tools_override) AND json_type(allowed_tools_override) = 'array')),
  allowed_skills_override    TEXT CHECK (allowed_skills_override IS NULL OR (json_valid(allowed_skills_override) AND json_type(allowed_skills_override) = 'array')),
  allowed_mcp_override       TEXT CHECK (allowed_mcp_override IS NULL OR (json_valid(allowed_mcp_override) AND json_type(allowed_mcp_override) = 'array')),
  max_usd_per_month_override REAL CHECK (max_usd_per_month_override IS NULL OR max_usd_per_month_override > 0),
  who_can_ask                TEXT NOT NULL DEFAULT '{"mode":"owner_only","allowlist":[]}' CHECK (json_valid(who_can_ask)),
  notify_prefs               TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(notify_prefs)),
  look_around_cfg            TEXT NOT NULL DEFAULT '{"enabled":false}' CHECK (json_valid(look_around_cfg)),
  upkeep_cfg                 TEXT NOT NULL DEFAULT '{"enabled":false,"consecutive_failures":0}' CHECK (json_valid(upkeep_cfg)),
  stale_after_hours          INTEGER NOT NULL DEFAULT 72 CHECK (stale_after_hours BETWEEN 1 AND 720),
  created_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  UNIQUE (team_id, slug),
  CHECK (avatar_kind != 'animation' OR avatar_poster_ref IS NOT NULL)
);
CREATE UNIQUE INDEX bots_one_boss_per_team_uniq ON bots (team_id) WHERE is_boss = 1 AND archived = 0;
CREATE INDEX bots_team_idx ON bots (team_id, archived, is_boss DESC, name);

-- 4) Dokumen SOUL dan MEMORY per Bot (Lapis 3 memori)
CREATE TABLE bot_docs (
  bot_id     TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  doc_kind   TEXT NOT NULL CHECK (doc_kind IN ('soul', 'memory')),
  content    TEXT NOT NULL DEFAULT '' CHECK (length(content) <= 65536),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (bot_id, doc_kind)
);

-- 5) Riwayat & entri memori terstruktur per Bot
CREATE TABLE bot_doc_revisions (
  id           TEXT PRIMARY KEY,
  bot_id       TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  doc_kind     TEXT NOT NULL CHECK (doc_kind IN ('soul', 'memory')),
  version      INTEGER NOT NULL,
  content      TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('owner', 'bot_chat', 'upkeep', 'import', 'undo')),
  summary      TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
CREATE INDEX bot_doc_revisions_bot_idx ON bot_doc_revisions (bot_id, doc_kind, version DESC);

-- 6) Antrean proposal dari AI/Bot (35.6e propose_bot_config & 35.8c propose_bot)
CREATE TABLE bot_proposals (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('config_diff', 'new_bot')),
  team_id         TEXT NOT NULL REFERENCES bot_teams (id) ON DELETE CASCADE,
  target_bot_id   TEXT REFERENCES bots (id) ON DELETE CASCADE,
  proposer_bot_id TEXT REFERENCES bots (id) ON DELETE SET NULL,
  conversation_id TEXT REFERENCES conversations (id) ON DELETE SET NULL,
  payload         TEXT NOT NULL CHECK (json_valid(payload)),
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  decided_at      TEXT
);
CREATE INDEX bot_proposals_team_status_idx ON bot_proposals (team_id, status, created_at DESC);
CREATE INDEX bot_proposals_rate_idx ON bot_proposals (proposer_bot_id, kind, created_at DESC);

-- 7) Penambahan team_id dan bot_id ke tabel eksisting (ALTER TABLE ADD COLUMN tidak memicu trigger updated_at)
ALTER TABLE conversations ADD COLUMN team_id TEXT NOT NULL DEFAULT 'umum';
ALTER TABLE conversations ADD COLUMN bot_id TEXT;
CREATE INDEX conversations_team_updated_idx ON conversations (team_id, updated_at DESC);
CREATE INDEX conversations_bot_updated_idx ON conversations (bot_id, updated_at DESC);

ALTER TABLE scheduled_jobs ADD COLUMN team_id TEXT NOT NULL DEFAULT 'umum';
ALTER TABLE scheduled_jobs ADD COLUMN bot_id TEXT;
CREATE INDEX scheduled_jobs_team_status_idx ON scheduled_jobs (team_id, status);

ALTER TABLE webhooks ADD COLUMN team_id TEXT NOT NULL DEFAULT 'umum';
ALTER TABLE webhooks ADD COLUMN bot_id TEXT;
CREATE INDEX webhooks_team_enabled_idx ON webhooks (team_id, enabled);

ALTER TABLE workflows ADD COLUMN team_id TEXT NOT NULL DEFAULT 'umum';
ALTER TABLE workflows ADD COLUMN bot_id TEXT;
CREATE INDEX workflows_team_created_idx ON workflows (team_id, created_at DESC);

ALTER TABLE workflow_runs ADD COLUMN team_id TEXT NOT NULL DEFAULT 'umum';
ALTER TABLE workflow_runs ADD COLUMN bot_id TEXT;
CREATE INDEX workflow_runs_team_created_idx ON workflow_runs (team_id, created_at DESC);

ALTER TABLE usage_calls ADD COLUMN team_id TEXT;
ALTER TABLE usage_calls ADD COLUMN bot_id TEXT;
CREATE INDEX usage_calls_team_day_idx ON usage_calls (team_id, day);
CREATE INDEX usage_calls_bot_day_idx ON usage_calls (bot_id, day);

ALTER TABLE notifications ADD COLUMN team_id TEXT;
ALTER TABLE notifications ADD COLUMN bot_id TEXT;
CREATE INDEX notifications_team_read_idx ON notifications (team_id, read_at, id DESC);

-- 8) Seed atomik Tim bawaan 'umum' ('General') + catatan kosong + Boss General (O-35-5)
INSERT OR IGNORE INTO bot_teams (
  id, slug, name, description, is_default, pinned, sidebar_order, default_work_mode
) VALUES (
  'umum', 'umum', 'General', 'Default team for general chats and bots.', 1, 1, 0, 'manual'
);

INSERT OR IGNORE INTO bot_team_docs (team_id, doc_kind, content, version)
VALUES ('umum', 'notes', '', 1);

INSERT OR IGNORE INTO bots (
  id, team_id, slug, name, role_tag, description, is_boss, inherit_global
) VALUES (
  'boss-umum', 'umum', 'boss', 'Boss General', 'boss', 'Default orchestrator for the General team.', 1, 0
);

INSERT OR IGNORE INTO bot_docs (bot_id, doc_kind, content, version)
VALUES (
  'boss-umum',
  'soul',
  'You are Boss General, the orchestrator for the General team. Help the owner plan work, coordinate tasks within this team, and suggest clear next steps. Never modify other bots'' settings directly and never contact bosses of other teams; propose changes only when appropriate and wait for owner approval.',
  1
);

INSERT OR IGNORE INTO bot_docs (bot_id, doc_kind, content, version)
VALUES ('boss-umum', 'memory', '', 1);

INSERT OR IGNORE INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary)
VALUES (
  'seed-boss-umum-soul-v1',
  'boss-umum',
  'soul',
  1,
  'You are Boss General, the orchestrator for the General team. Help the owner plan work, coordinate tasks within this team, and suggest clear next steps. Never modify other bots'' settings directly and never contact bosses of other teams; propose changes only when appropriate and wait for owner approval.',
  'owner',
  'initial'
);

INSERT OR IGNORE INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary)
VALUES ('seed-boss-umum-memory-v1', 'boss-umum', 'memory', 1, '', 'owner', 'initial');
