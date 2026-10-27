-- Fase 18.1: mode pengerjaan per percakapan (manual | plan | auto). Bawaan manual = perilaku persetujuan yang sudah ada.
ALTER TABLE conversations ADD COLUMN work_mode TEXT NOT NULL DEFAULT 'manual';
