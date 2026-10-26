-- 15.12-e: hasil run agent coding yang sudah digabung ke cabang kerja (lewat kartu persetujuan terpisah).
ALTER TABLE agent_runs ADD COLUMN merged_at TEXT;
ALTER TABLE agent_runs ADD COLUMN merged_into TEXT;
ALTER TABLE agent_runs ADD COLUMN merge_commit TEXT;
