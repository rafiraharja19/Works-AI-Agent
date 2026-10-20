-- Fase 5: jumlah token yang dipakai tiap subagent (NULL = tidak diketahui provider)
ALTER TABLE subagent_runs ADD COLUMN tokens INTEGER;
