-- 15.9-d: pin server MCP. Diisi saat pengguna menyetujui (perintah/versi) dan saat sambungan pertama sesudahnya (hash daftar tool).
-- ``reapproval`` = 1 bila perintah atau daftar tool berubah sejak disetujui: server tidak dijalankan/ditawarkan sampai disetujui lagi.
ALTER TABLE mcp_servers ADD COLUMN pinned_command TEXT;
ALTER TABLE mcp_servers ADD COLUMN pinned_version TEXT;
ALTER TABLE mcp_servers ADD COLUMN tools_hash TEXT;
ALTER TABLE mcp_servers ADD COLUMN reapproval INTEGER NOT NULL DEFAULT 0 CHECK (reapproval IN (0, 1));
