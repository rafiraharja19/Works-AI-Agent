-- Migration: reminder pribadi (bukan agenda kampus bersama)
--
-- Beda dengan `reminders` (agenda kampus, dibuat Admin, terlihat semua
-- orang) -- tabel ini murni milik satu user, dibuat/diubah/dihapus lewat
-- TasKU Buddy (function-calling BE-4) maupun UI biasa. Tidak ada relasi ke
-- `reminders`/`reminder_completions`.

CREATE TABLE IF NOT EXISTS public.personal_reminders (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title        text NOT NULL,
  detail       text,
  category     text,
  due_at       timestamptz,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS personal_reminders_user_due_idx
  ON public.personal_reminders (user_id, due_at);

CREATE INDEX IF NOT EXISTS personal_reminders_user_completed_idx
  ON public.personal_reminders (user_id, is_completed);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_reminders TO authenticated;
GRANT ALL ON public.personal_reminders TO service_role;

ALTER TABLE public.personal_reminders ENABLE ROW LEVEL SECURITY;

-- CRUD penuh, tapi hanya untuk baris milik sendiri.
DROP POLICY IF EXISTS "personal reminders select own" ON public.personal_reminders;
CREATE POLICY "personal reminders select own" ON public.personal_reminders
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "personal reminders insert own" ON public.personal_reminders;
CREATE POLICY "personal reminders insert own" ON public.personal_reminders
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "personal reminders update own" ON public.personal_reminders;
CREATE POLICY "personal reminders update own" ON public.personal_reminders
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "personal reminders delete own" ON public.personal_reminders;
CREATE POLICY "personal reminders delete own" ON public.personal_reminders
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP TRIGGER IF EXISTS personal_reminders_updated_at ON public.personal_reminders;
CREATE TRIGGER personal_reminders_updated_at
  BEFORE UPDATE ON public.personal_reminders
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
