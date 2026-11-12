-- 20.3 tahap C: usulan profil subagen dari model utama. Usulan TIDAK membuat profil; pemilik yang membuat (profil jadi mati) atau menolak.
-- Usulan yang ditolak disimpan supaya id yang sama tidak diusulkan ulang sampai pemilik mengatur ulang.
CREATE TABLE subagent_profile_proposals (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    fields TEXT NOT NULL,
    reason TEXT NOT NULL,
    similar_to TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'created', 'dismissed')),
    conversation_id TEXT,
    created_at TEXT NOT NULL,
    decided_at TEXT
);
CREATE INDEX idx_subagent_profile_proposals_status ON subagent_profile_proposals (status, created_at);
