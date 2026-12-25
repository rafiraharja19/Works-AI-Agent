-- Fase 35.9 (C1): mode jadwal kini ikut membatasi giliran Bot. Jadwal Bot ``manual`` yang selama ini berjalan ``auto`` (mode efektif Bot-nya auto)
-- ditulis ``auto`` supaya perilakunya tidak berubah. Jadwal ``plan``, Bot Full access, dan jadwal tanpa Bot tidak disentuh.
CREATE TEMP TABLE bot_job_auto AS
SELECT j.id, j.name, j.bot_id
FROM scheduled_jobs j JOIN bots b ON b.id = j.bot_id JOIN bot_teams t ON t.id = b.team_id
WHERE j.mode = 'manual' AND (
  (t.default_work_mode = 'auto' AND (b.work_mode_override IS NULL OR b.work_mode_override IN ('auto', 'full_access')))
  OR (t.default_work_mode = 'full_access' AND b.work_mode_override = 'auto')
);

INSERT INTO audit_log (channel, actor, tool, tier, decision, summary, detail)
SELECT 'scheduler', 'system', 'schedule_mode_migration', 'admin', 'executed',
  'Schedule "' || name || '" changed from Manual to Auto to keep how its Bot already ran it',
  json_object('job_id', id, 'bot_id', bot_id, 'from', 'manual', 'to', 'auto')
FROM bot_job_auto;

UPDATE scheduled_jobs
SET mode = 'auto', envelope_hash = job_envelope_resign(instruction, schedule_kind, schedule_spec, envelope, envelope_hash)
WHERE id IN (SELECT id FROM bot_job_auto);

DROP TABLE bot_job_auto;
