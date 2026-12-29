-- Fase 31e.9b: fakta yang berubah ditandai diganti (riwayat), fakta sementara punya akhir berlaku, dan asal dicatat saat disimpan.
-- Baris lama: origin NULL = tidak diketahui (tidak ditebak belakangan). Tanpa FK: hapus diurus agent_memory.delete.
ALTER TABLE agent_memories ADD COLUMN superseded_by TEXT;
ALTER TABLE agent_memories ADD COLUMN superseded_at TEXT;
ALTER TABLE agent_memories ADD COLUMN expires_at TEXT;
ALTER TABLE agent_memories ADD COLUMN origin TEXT CHECK (origin IN ('owner_said', 'owner_approved', 'outside', 'import'));
CREATE INDEX idx_agent_memories_superseded ON agent_memories(superseded_by) WHERE superseded_by IS NOT NULL;
