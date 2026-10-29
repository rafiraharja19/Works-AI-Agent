-- Fase 19.3: prasyarat skill (program, variabel lingkungan, OS, tool) yang dibaca dari SKILL.md saat disetujui. JSON; NULL = skill lama, dihitung dari folder saat dibutuhkan.
ALTER TABLE agent_skills ADD COLUMN requirements TEXT;
