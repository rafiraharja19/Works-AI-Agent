-- Panel Sumber (FE-5.2): item agenda/tugas di balik jawaban RAG, ditautkan ke dashboard.
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS sources jsonb;
