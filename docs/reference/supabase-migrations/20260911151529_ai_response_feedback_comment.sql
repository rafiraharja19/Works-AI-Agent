-- FE-5: kolom komentar opsional saat user memberi dislike ("apa yang kurang?").
ALTER TABLE public.ai_response_feedback
  ADD COLUMN IF NOT EXISTS comment text;
