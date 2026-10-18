-- Migration: AI usage counters (rate-limit / kuota harian)
--
-- Backend AI (service-role) menambah penghitung sebelum panggilan mahal
-- (teks `pro`, image-gen, TTS). Browser hanya boleh MEMBACA kuota miliknya
-- sendiri untuk hint "kuota pro: 12/20 hari ini". Reset implisit per hari
-- lewat kolom `day` yang menjadi bagian primary key.

CREATE TABLE IF NOT EXISTS public.ai_usage (
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day         date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  text_calls  integer NOT NULL DEFAULT 0,
  pro_calls   integer NOT NULL DEFAULT 0,
  image_calls integer NOT NULL DEFAULT 0,
  tts_calls   integer NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

GRANT SELECT ON public.ai_usage TO authenticated;
GRANT ALL ON public.ai_usage TO service_role;

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

-- Hanya baca kuota sendiri. Tidak ada policy tulis: hanya service-role yang
-- menambah penghitung (bypass RLS).
DROP POLICY IF EXISTS "own usage select" ON public.ai_usage;
CREATE POLICY "own usage select" ON public.ai_usage
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP TRIGGER IF EXISTS ai_usage_updated_at ON public.ai_usage;
CREATE TRIGGER ai_usage_updated_at
  BEFORE UPDATE ON public.ai_usage
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
