-- Phase 246: satu keputusan approve/reject per operasi pada pesan assistant.
-- Kunci utama menjadi klaim idempoten backend sebelum operasi dijalankan.
CREATE TABLE IF NOT EXISTS public.action_decisions (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  op_id text NOT NULL CHECK (char_length(op_id) BETWEEN 1 AND 64),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('approve', 'reject')),
  status text NOT NULL CHECK (status IN ('pending', 'applied', 'rejected', 'failed')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, op_id)
);

-- Indeks untuk pembacaan keputusan milik pengguna, dari yang terbaru.
CREATE INDEX IF NOT EXISTS action_decisions_user_created_idx
  ON public.action_decisions (user_id, created_at DESC);

DROP TRIGGER IF EXISTS action_decisions_updated_at ON public.action_decisions;
CREATE TRIGGER action_decisions_updated_at
  BEFORE UPDATE ON public.action_decisions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.action_decisions ENABLE ROW LEVEL SECURITY;

-- Klien hanya boleh membaca keputusan miliknya; penulisan dilakukan backend.
DROP POLICY IF EXISTS "action decisions select own" ON public.action_decisions;
CREATE POLICY "action decisions select own" ON public.action_decisions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.action_decisions FROM anon, authenticated;
GRANT SELECT ON public.action_decisions TO authenticated;
GRANT ALL ON public.action_decisions TO service_role;

-- Reversal: hapus tabel hanya setelah kode pemakainya dihentikan dan data dicadangkan.
-- DROP TABLE IF EXISTS public.action_decisions;
