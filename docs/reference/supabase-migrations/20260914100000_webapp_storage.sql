-- Migration: tabel penyimpanan persisten untuk artifact web-app (window.storage)
--
-- Analog Persistent Storage API di Claude Artifacts (claude-artifacts-spec.md
-- bagian 5), disederhanakan ke scope PERSONAL saja -- TasKU tidak punya
-- konsep artifact ID persisten seperti Claude asli (web-app artifact di sini
-- menempel ke satu pesan/percakapan, tidak bisa dibuka ulang lintas user),
-- jadi mode "shared" dari spec asli TIDAK diimplementasikan di sini.

CREATE TABLE IF NOT EXISTS public.webapp_storage (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key        text NOT NULL,
  value      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, key)
);

CREATE INDEX IF NOT EXISTS webapp_storage_user_key_idx
  ON public.webapp_storage (user_id, key);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.webapp_storage TO authenticated;
GRANT ALL ON public.webapp_storage TO service_role;

ALTER TABLE public.webapp_storage ENABLE ROW LEVEL SECURITY;

-- CRUD penuh, tapi hanya untuk baris milik sendiri.
DROP POLICY IF EXISTS "webapp storage select own" ON public.webapp_storage;
CREATE POLICY "webapp storage select own" ON public.webapp_storage
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "webapp storage insert own" ON public.webapp_storage;
CREATE POLICY "webapp storage insert own" ON public.webapp_storage
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "webapp storage update own" ON public.webapp_storage;
CREATE POLICY "webapp storage update own" ON public.webapp_storage
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "webapp storage delete own" ON public.webapp_storage;
CREATE POLICY "webapp storage delete own" ON public.webapp_storage
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP TRIGGER IF EXISTS webapp_storage_updated_at ON public.webapp_storage;
CREATE TRIGGER webapp_storage_updated_at
  BEFORE UPDATE ON public.webapp_storage
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
