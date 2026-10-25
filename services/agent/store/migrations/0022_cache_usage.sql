-- Fase 15.3-b: token cache per provider dan hari (dibaca pane Usage, 15.3-f).
-- cached_tokens = token masukan yang dilayani dari cache prompt (bagian dari input_tokens); cache_write_tokens = token yang ditulis ke cache (Anthropic).
ALTER TABLE provider_usage ADD COLUMN cached_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE provider_usage ADD COLUMN cache_write_tokens INTEGER NOT NULL DEFAULT 0;
