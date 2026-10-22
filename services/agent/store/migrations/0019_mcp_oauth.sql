-- Fase 12 (D10): server MCP jarak jauh yang memakai OAuth. Token dan data klien OAuth disimpan terenkripsi di `secrets` (bukan di tabel ini).
ALTER TABLE mcp_servers ADD COLUMN auth TEXT NOT NULL DEFAULT 'none' CHECK (auth IN ('none', 'oauth'));
