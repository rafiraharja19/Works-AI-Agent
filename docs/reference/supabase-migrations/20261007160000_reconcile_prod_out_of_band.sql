-- Phase 255 (audit M6/N5): catat di repo objek PRODUKSI yang dibuat di luar riwayat migrasi, supaya database baru
-- yang dibangun dari repo mereproduksi produksi. Definisi disalin dari katalog produksi `akuaygnhibyxtairrkkj`
-- (dibaca read-only 2026-10-07). Semua pernyataan idempoten; di produksi hasil akhirnya identik dengan keadaan sekarang.

-- 1. Bucket privat yang dipakai frontend (src/lib/avatars.ts, src/lib/attachments.ts, src/lib/reminders.ts).
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('agenda-attachments', 'agenda-attachments', false),
  ('avatars', 'avatars', false),
  ('task-submissions', 'task-submissions', false)
ON CONFLICT (id) DO NOTHING;

-- 2. reminders: default kategori produksi, penanda "besok", dan pencarian teks berbahasa Indonesia.
ALTER TABLE public.reminders ALTER COLUMN category SET DEFAULT 'tugas';
ALTER TABLE public.reminders ADD COLUMN IF NOT EXISTS is_due_tomorrow boolean NOT NULL DEFAULT false;
ALTER TABLE public.reminders ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector(
      'indonesian'::regconfig,
      COALESCE(title, '') || ' ' || COALESCE(course, '') || ' ' || COALESCE(category, '') || ' ' || COALESCE(detail, '')
    )
  ) STORED;
CREATE INDEX IF NOT EXISTS reminders_search_idx ON public.reminders USING gin (search_vector);

-- 3. Fungsi penanda "besok" (internal; tidak dapat dipanggil klien) dan pencarian agenda (SECURITY INVOKER: RLS berlaku).
CREATE OR REPLACE FUNCTION public.mark_reminders_due_tomorrow()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ begin update public.reminders set is_due_tomorrow = (at::date = (now() + interval '1 day')::date); end; $function$;
REVOKE ALL ON FUNCTION public.mark_reminders_due_tomorrow() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.search_reminders(query text)
 RETURNS TABLE(id uuid, title text, course text, category text, day_label text, date_label text, time_label text, detail text, rank real)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$ select id, title, course, category, day_label, date_label, time_label, detail, ts_rank(search_vector, websearch_to_tsquery('indonesian', query)) as rank from public.reminders where search_vector @@ websearch_to_tsquery('indonesian', query) order by rank desc limit 5; $function$;

-- 4. room_members: policy "lihat keanggotaan sendiri" yang ada di produksi tetapi tidak pernah dibuat oleh migrasi
--    (20260905010000 menyebutnya sebagai policy yang sudah ada di database lama).
DROP POLICY IF EXISTS "user can view own membership" ON public.room_members;
CREATE POLICY "user can view own membership"
  ON public.room_members FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- 5. Trigger sinkron nama peran: produksi memicu pada setiap INSERT/UPDATE profiles (bukan hanya kolom full_name).
DROP TRIGGER IF EXISTS profiles_sync_role_name ON public.profiles;
CREATE TRIGGER profiles_sync_role_name
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_user_role_name();

-- 6. Realtime: produksi TIDAK mempublikasikan reminders (frontend juga tidak berlangganan). reminders memakai
--    REPLICA IDENTITY FULL dan kini punya kolom generated search_vector; mulai PostgreSQL 18 UPDATE pada tabel
--    seperti itu gagal bila tabelnya dipublikasikan ("Replica identity must not contain unpublished generated columns").
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'reminders'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.reminders;
  END IF;
END $$;

-- Reversal (komentar saja; jalankan hanya dengan persetujuan):
-- ALTER PUBLICATION supabase_realtime ADD TABLE public.reminders;  -- hanya bila kolom generated tidak lagi ada
-- DROP TRIGGER IF EXISTS profiles_sync_role_name ON public.profiles;
-- CREATE TRIGGER profiles_sync_role_name AFTER INSERT OR UPDATE OF full_name ON public.profiles
--   FOR EACH ROW EXECUTE FUNCTION public.sync_user_role_name();
-- DROP POLICY IF EXISTS "user can view own membership" ON public.room_members;
-- DROP FUNCTION IF EXISTS public.search_reminders(text);
-- DROP FUNCTION IF EXISTS public.mark_reminders_due_tomorrow();
-- DROP INDEX IF EXISTS public.reminders_search_idx;
-- ALTER TABLE public.reminders DROP COLUMN IF EXISTS search_vector, DROP COLUMN IF EXISTS is_due_tomorrow;
-- ALTER TABLE public.reminders ALTER COLUMN category SET DEFAULT 'deadline';
