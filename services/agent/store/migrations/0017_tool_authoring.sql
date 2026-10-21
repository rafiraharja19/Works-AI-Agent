-- Fase 9.6a: permintaan agent mencakup tool (selain skill). item_kind membedakan; nama skill dan tool berbagi ruang nama di registry.
ALTER TABLE skill_requests ADD COLUMN item_kind TEXT NOT NULL DEFAULT 'skill' CHECK (item_kind IN ('skill', 'tool'));
