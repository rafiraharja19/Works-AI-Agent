-- Phase 174: status AI per percakapan (lampu indikator di sidebar riwayat /bot).
--
-- ai_status : idle | generating | awaiting_input. Ditulis backend AI (service role) di awal/akhir turn dan saat
--             tool ask_user_question menjeda turn.
-- unread    : true bila jawaban AI selesai tetapi percakapan belum dibuka pengguna (lampu hijau menyala terus).
--             Dihapus frontend (pemilik) saat percakapan dibuka.
-- ai_status_at : waktu status terakhir berubah; dipakai pembersih status `generating` yang basi.
--
-- Perubahan tiga kolom ini TIDAK boleh menggeser updated_at: sidebar mengurutkan/mengelompokkan riwayat memakai
-- updated_at, jadi tiap kedip status akan mengacak urutan daftar. Trigger khusus conversations menggantikan trigger
-- generik hanya untuk tabel ini.

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS ai_status text NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS unread boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_status_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'conversations_ai_status_check' AND conrelid = 'public.conversations'::regclass
  ) THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_ai_status_check
      CHECK (ai_status IN ('idle', 'generating', 'awaiting_input'));
  END IF;
END $$;

-- Pembersih status basi hanya menyentuh baris `generating`.
CREATE INDEX IF NOT EXISTS conversations_generating_status_at_idx
  ON public.conversations (ai_status_at)
  WHERE ai_status = 'generating';

CREATE OR REPLACE FUNCTION public.conversations_touch_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- ai_status_at otomatis mengikuti perubahan status, kecuali penulis mengisinya sendiri (heartbeat).
  IF NEW.ai_status IS DISTINCT FROM OLD.ai_status
     AND NEW.ai_status_at IS NOT DISTINCT FROM OLD.ai_status_at THEN
    NEW.ai_status_at := now();
  END IF;

  -- Hanya kolom status yang berubah -> updated_at dibiarkan.
  IF (to_jsonb(NEW) - 'ai_status' - 'unread' - 'ai_status_at' - 'updated_at')
     IS NOT DISTINCT FROM
     (to_jsonb(OLD) - 'ai_status' - 'unread' - 'ai_status_at' - 'updated_at') THEN
    NEW.updated_at := OLD.updated_at;
  ELSE
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.conversations_touch_row() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS conversations_updated_at ON public.conversations;
CREATE TRIGGER conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.conversations_touch_row();

-- Dipanggil backend (service role) saat start dan berkala: turn yang mati tanpa sempat menulis `idle`
-- (restart server, proses terbunuh) tidak boleh membuat lampu hijau nyangkut selamanya.
-- `awaiting_input` sengaja tidak disapu: jeda menunggu jawaban user memang bisa lama dan datanya tersimpan
-- di pending_tool_calls.
CREATE OR REPLACE FUNCTION public.reset_stale_ai_status(p_max_age interval DEFAULT interval '15 minutes')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  UPDATE public.conversations
     SET ai_status = 'idle'
   WHERE ai_status = 'generating'
     AND ai_status_at < now() - p_max_age;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_stale_ai_status(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_stale_ai_status(interval) TO service_role;

-- Realtime: sidebar berlangganan perubahan baris conversations (RLS "own conversations select" tetap berlaku).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'conversations'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  END IF;
END $$;
