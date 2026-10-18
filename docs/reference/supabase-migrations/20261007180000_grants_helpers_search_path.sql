-- Phase 277: grant tabel minimal, penjaga helper keanggotaan, dan search_path tetap (N2, N3, N4).
-- Operasi dapat dijalankan ulang; CREATE OR REPLACE mempertahankan ACL EXECUTE helper yang ada.

-- N2: klien tidak memerlukan TRUNCATE, TRIGGER, REFERENCES, atau UPDATE room_members.
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE UPDATE ON public.room_members FROM authenticated;

-- N3: klien hanya boleh memeriksa pengguna yang sesuai auth.uid().
-- service_role dan pemanggil tanpa klaim JWT tetap memakai logika asal tanpa pembatasan ini.
-- Signature, atribut fungsi, search_path, dan logika EXISTS mengikuti definisi terakhir di repo.
CREATE OR REPLACE FUNCTION public.is_room_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.role() IN ('anon', 'authenticated')
      AND p_user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.room_members
      WHERE room_id = p_room_id AND user_id = p_user_id
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_room_creator(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.role() IN ('anon', 'authenticated')
      AND p_user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.rooms
      WHERE id = p_room_id AND created_by = p_user_id
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_task(p_task_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.role() IN ('anon', 'authenticated')
      AND p_user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.tasks t
      WHERE t.id = p_task_id
        AND (
          t.created_by = p_user_id
          OR public.is_room_creator(t.room_id, p_user_id)
        )
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_task_room_member(p_task_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.role() IN ('anon', 'authenticated')
      AND p_user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.tasks t
      JOIN public.room_members rm ON rm.room_id = t.room_id
      WHERE t.id = p_task_id
        AND rm.user_id = p_user_id
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_task_room_creator(p_task_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.role() IN ('anon', 'authenticated')
      AND p_user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.tasks t
      JOIN public.rooms r ON r.id = t.room_id
      WHERE t.id = p_task_id
        AND r.created_by = p_user_id
    )
  END;
$$;

-- Samakan ACL dengan produksi (koreksi audit Claude): di produksi service_role memegang EXECUTE pada fungsi-fungsi ini
-- (warisan default privileges Supabase lama yang ikut terbawa saat proyek dipindahkan); repo tidak pernah menuliskannya, sehingga
-- database yang dibangun dari repo berbeda. Di produksi pernyataan ini tidak mengubah apa pun.
GRANT EXECUTE ON FUNCTION
  public.bootstrap_user(uuid),
  public.can_manage_task(uuid, uuid),
  public.enforce_submission_limits(),
  public.finalize_room_task_submission(uuid),
  public.find_room_by_access_code(text),
  public.handle_new_user(),
  public.is_room_creator(uuid, uuid),
  public.is_room_member(uuid, uuid),
  public.is_task_room_creator(uuid, uuid),
  public.is_task_room_member(uuid, uuid),
  public.list_task_storage_objects(uuid),
  public.mark_reminders_due_tomorrow(),
  public.record_task_progress_history(),
  public.room_task_submission_is_own_draft(text),
  public.shared_room_member_identities(uuid[]),
  public.sync_user_role_name(),
  public.task_allows_submission(uuid),
  public.update_updated_at_column()
TO service_role;

-- N4: tetapkan search_path; search_messages mengikuti migrasi 20261001150000.
ALTER FUNCTION public.update_updated_at_column() SET search_path = public;
ALTER FUNCTION public.search_messages(text, integer) SET search_path = public, pg_temp;

-- Reversal (hanya panduan, tidak dijalankan oleh migrasi ini):
-- Pulihkan grant tabel sesuai snapshot ACL sebelum migrasi, termasuk UPDATE room_members bila tercatat.
-- Pulihkan isi is_room_member/is_room_creator dari 20260905010000_fix_room_members_rls_recursion.sql.
-- Pulihkan isi can_manage_task dari 20260906160000_create_task_attachments.sql.
-- Pulihkan isi is_task_room_member dari 20260906100000_create_task_progress.sql.
-- Pulihkan isi is_task_room_creator dari 20260906180000_create_room_task_submissions.sql.
-- Gunakan CREATE OR REPLACE tanpa mengubah ACL EXECUTE, termasuk ACL dari 20260906200000.
-- Pulihkan search_path sesuai proconfig sebelumnya; RESET hanya bila sebelumnya tidak ditetapkan:
-- ALTER FUNCTION public.update_updated_at_column() RESET search_path;
-- ALTER FUNCTION public.search_messages(text, integer) RESET search_path;
