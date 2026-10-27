-- Fase 18.5b: amplop izin per jadwal (persetujuan di depan). envelope = JSON; envelope_hash mengikat persetujuan ke isi job (instruksi, jadwal, mode, amplop).
ALTER TABLE scheduled_jobs ADD COLUMN envelope TEXT;
ALTER TABLE scheduled_jobs ADD COLUMN envelope_hash TEXT;
ALTER TABLE scheduled_jobs ADD COLUMN envelope_approved_at TEXT;
