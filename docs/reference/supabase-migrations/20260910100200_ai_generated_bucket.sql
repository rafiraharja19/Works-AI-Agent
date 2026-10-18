-- Migration: private storage bucket untuk gambar hasil AI (image-gen / Nano Banana)
--
-- Path objek: `ai-generated/<user_id>/<conversation_id>/<uuid>.png`.
-- Backend AI (service-role) yang meng-upload. Browser boleh MEMBACA objek di
-- bawah prefiks user_id-nya sendiri (segmen folder pertama = auth.uid()).
-- Tidak ada akses tulis dari browser.

INSERT INTO storage.buckets (id, name, public)
VALUES ('ai-generated', 'ai-generated', false)
ON CONFLICT (id) DO NOTHING;

-- Baca hanya objek milik sendiri (folder pertama pada path = user_id).
DROP POLICY IF EXISTS "ai-generated read own" ON storage.objects;
CREATE POLICY "ai-generated read own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'ai-generated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Tidak ada policy INSERT/UPDATE/DELETE untuk `authenticated`: hanya service-role
-- (bypass RLS) yang menulis ke bucket ini.
