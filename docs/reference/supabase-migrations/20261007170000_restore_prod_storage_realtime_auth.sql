-- Phase 255 (audit M6): pulihkan di PRODUKSI objek skema storage/auth dan publikasi realtime yang ada di repo (dan di
-- proyek lama `elmnqfufqbjhjmuaydur`) tetapi hilang di produksi `akuaygnhibyxtairrkkj` setelah proyek dipindahkan.
-- Dampak bila tidak dipulihkan: unggah/baca/hapus lampiran & pengumpulan tugas room dari browser ditolak RLS, staf
-- tidak bisa mengunggah lampiran agenda, pembuat agenda tidak bisa membaca berkas pengumpulan, komentar agenda tidak
-- real-time, dan profil pengguna baru hanya dibuat lewat RPC bootstrap_user.
-- Definisi disalin apa adanya dari migrasi asal (disebut per bagian). Idempoten; pada database yang dibangun dari repo
-- hasil akhirnya tidak berubah. Data produksi sudah dicek read-only 2026-10-07: 0 pelanggaran constraint bagian 6.
-- WAJIB persetujuan user sebelum diterapkan ke produksi.

-- 1. Lampiran tugas room (20260906160000_create_task_attachments, 20260906230000_task_attachments_restrict_storage_insert)
DROP POLICY IF EXISTS "members read task attachment objects" ON storage.objects;
CREATE POLICY "members read task attachment objects"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'task-attachments'
    AND public.is_task_room_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "creator or owner upload task attachment objects" ON storage.objects;
CREATE POLICY "creator or owner upload task attachment objects"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'task-attachments'
    AND public.can_manage_task(((storage.foldername(name))[1])::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "creator or owner delete task attachment objects" ON storage.objects;
CREATE POLICY "creator or owner delete task attachment objects"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'task-attachments'
    AND public.can_manage_task(((storage.foldername(name))[1])::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "task attachments restrict object inserts" ON storage.objects;
CREATE POLICY "task attachments restrict object inserts"
  ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id <> 'task-attachments'
    OR public.can_manage_task(((storage.foldername(name))[1])::uuid, auth.uid())
  );

-- 2. Pengumpulan tugas room (20260906180000, 20260906190000, 20260906220000, 20260906240000)
DROP POLICY IF EXISTS "read room task submission objects" ON storage.objects;
CREATE POLICY "read room task submission objects"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'room-task-submissions'
    AND (
      ((storage.foldername(name))[2])::uuid = auth.uid()
      OR public.is_task_room_creator(((storage.foldername(name))[1])::uuid, auth.uid())
    )
  );

DROP POLICY IF EXISTS "write room task submission objects" ON storage.objects;
CREATE POLICY "write room task submission objects"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'room-task-submissions'
    AND ((storage.foldername(name))[2])::uuid = auth.uid()
    AND public.is_task_room_member(((storage.foldername(name))[1])::uuid, auth.uid())
    AND public.task_allows_submission(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS "room task submissions restrict object inserts" ON storage.objects;
CREATE POLICY "room task submissions restrict object inserts"
  ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id <> 'room-task-submissions'
    OR (
      ((storage.foldername(name))[2])::uuid = auth.uid()
      AND public.is_task_room_member(((storage.foldername(name))[1])::uuid, auth.uid())
      AND public.task_allows_submission(((storage.foldername(name))[1])::uuid)
    )
  );

DROP POLICY IF EXISTS "creator or owner delete room task submission objects" ON storage.objects;
CREATE POLICY "creator or owner delete room task submission objects"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'room-task-submissions'
    AND public.can_manage_task(((storage.foldername(name))[1])::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "submitter deletes own draft submission object" ON storage.objects;
CREATE POLICY "submitter deletes own draft submission object"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'room-task-submissions'
    AND ((storage.foldername(name))[2])::uuid = auth.uid()
    AND public.room_task_submission_is_own_draft(name)
  );

-- 3. Lampiran agenda oleh staf dan berkas pengumpulan agenda (20260807082725, 20260801142831)
DROP POLICY IF EXISTS "Staff upload own agenda attachments" ON storage.objects;
CREATE POLICY "Staff upload own agenda attachments"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'agenda-attachments'
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid() AND ur.role IN ('admin','developer')
  )
);

DROP POLICY IF EXISTS "Staff update own agenda attachments" ON storage.objects;
CREATE POLICY "Staff update own agenda attachments"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'agenda-attachments'
  AND (
    ((storage.foldername(name))[1] = auth.uid()::text AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role IN ('admin','developer')))
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role = 'developer')
  )
)
WITH CHECK (
  bucket_id = 'agenda-attachments'
  AND (
    ((storage.foldername(name))[1] = auth.uid()::text AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role IN ('admin','developer')))
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role = 'developer')
  )
);

DROP POLICY IF EXISTS "Staff delete own agenda attachments" ON storage.objects;
CREATE POLICY "Staff delete own agenda attachments"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'agenda-attachments'
  AND (
    ((storage.foldername(name))[1] = auth.uid()::text AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role IN ('admin','developer')))
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role = 'developer')
  )
);

DROP POLICY IF EXISTS "Reminder creators read submission files" ON storage.objects;
CREATE POLICY "Reminder creators read submission files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'task-submissions'
    AND EXISTS (
      SELECT 1 FROM public.reminders rm
      WHERE rm.id::text = (storage.foldername(storage.objects.name))[1]
        AND rm.created_by = auth.uid()
    )
  );

-- 4. Realtime: agenda_comments dipakai src/components/comment-section.tsx (tanpa kolom generated, aman dipublikasikan).
--    reminders sengaja TIDAK dipublikasikan (lihat 20261007160000 bagian 6).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'agenda_comments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.agenda_comments;
  END IF;
END $$;

-- 5. Profil otomatis saat pendaftaran (trigger hilang di produksi). bootstrap_user tetap menjadi jaring pengaman;
--    keduanya idempoten (ON CONFLICT), jadi berjalan bersamaan aman.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 6. Integritas & indeks dari migrasi awal (20260802055518, 20260805040914) yang tidak ada di produksi.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.course_units'::regclass AND conname = 'course_units_name_key') THEN
    ALTER TABLE public.course_units ADD CONSTRAINT course_units_name_key UNIQUE (name);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.agenda_reminders'::regclass AND conname = 'agenda_reminders_offset_days_check') THEN
    ALTER TABLE public.agenda_reminders ADD CONSTRAINT agenda_reminders_offset_days_check CHECK (offset_days BETWEEN 0 AND 30);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.agenda_reminders'::regclass AND conname = 'agenda_reminders_offset_hours_check') THEN
    ALTER TABLE public.agenda_reminders ADD CONSTRAINT agenda_reminders_offset_hours_check CHECK (offset_hours BETWEEN 0 AND 23);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.agenda_reminders'::regclass AND conname = 'agenda_reminders_offset_minutes_check') THEN
    ALTER TABLE public.agenda_reminders ADD CONSTRAINT agenda_reminders_offset_minutes_check CHECK (offset_minutes BETWEEN 0 AND 59);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS agenda_reminders_reminder_id_idx ON public.agenda_reminders (reminder_id);
CREATE INDEX IF NOT EXISTS agenda_comments_reminder_idx ON public.agenda_comments (reminder_id, created_at);

-- Reversal (komentar saja; jalankan hanya dengan persetujuan): DROP POLICY untuk ke-13 policy di atas,
-- ALTER PUBLICATION supabase_realtime DROP TABLE public.agenda_comments;
-- DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
-- ALTER TABLE public.course_units DROP CONSTRAINT IF EXISTS course_units_name_key;
-- ALTER TABLE public.agenda_reminders DROP CONSTRAINT IF EXISTS agenda_reminders_offset_days_check,
--   DROP CONSTRAINT IF EXISTS agenda_reminders_offset_hours_check, DROP CONSTRAINT IF EXISTS agenda_reminders_offset_minutes_check;
-- DROP INDEX IF EXISTS public.agenda_reminders_reminder_id_idx, public.agenda_comments_reminder_idx;
