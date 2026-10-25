-- 15.9-b: manifes sidecar per item katalog (skill, server MCP, plugin). Tabel terpisah: tidak mengubah CHECK `agent_skills.source`.
-- Risiko dan isi kolom analisis diturunkan dari kode (`static_scan.py`), bukan dari klaim README.
CREATE TABLE catalog_items (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('skill', 'mcp', 'plugin')),
    name TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('git', 'zip', 'folder', 'manual')),
    url TEXT,
    subdir TEXT,
    commit_sha TEXT,
    license TEXT,
    tree_hash TEXT NOT NULL,
    risk TEXT NOT NULL DEFAULT 'low' CHECK (risk IN ('low', 'medium', 'high')),
    categories TEXT NOT NULL DEFAULT '[]',
    findings TEXT NOT NULL DEFAULT '[]',
    runtimes TEXT NOT NULL DEFAULT '[]',
    env_names TEXT NOT NULL DEFAULT '[]',
    api_hosts TEXT NOT NULL DEFAULT '[]',
    has_scripts INTEGER NOT NULL DEFAULT 0 CHECK (has_scripts IN (0, 1)),
    summary TEXT NOT NULL DEFAULT '',
    review_status TEXT NOT NULL DEFAULT 'new' CHECK (review_status IN ('new', 'queued', 'approved', 'rejected')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (kind, name, tree_hash)
);
CREATE INDEX catalog_items_status ON catalog_items (review_status, updated_at);
