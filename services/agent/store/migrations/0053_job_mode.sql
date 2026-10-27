-- Fase 18.5: mode pengerjaan per jadwal (manual | plan | auto). Bawaan manual = berhenti di needs_approval seperti sebelumnya.
ALTER TABLE scheduled_jobs ADD COLUMN mode TEXT NOT NULL DEFAULT 'manual';
