-- Fase 15.3-d: model pilihan pengguna untuk SATU percakapan (/model). NULL = pilihan otomatis (router dan peran).
ALTER TABLE conversations ADD COLUMN model_override TEXT;
