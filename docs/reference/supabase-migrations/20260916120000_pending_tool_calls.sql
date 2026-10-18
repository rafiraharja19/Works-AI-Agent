-- Migration: state Gemini yang dijeda (paused) saat model memanggil tool
-- ask_user_question -- analog resume mechanism di balik Claude
-- AskUserQuestion. `state` menyimpan representasi serializable dari
-- riwayat contents Gemini (termasuk thought_signature dari function_call
-- yang dijeda) plus model & system_instruction yang dipakai, supaya
-- backend bisa merekonstruksi dan melanjutkan generation persis di titik
-- yang sama setelah user menjawab pertanyaan. Satu conversation hanya
-- boleh punya SATU pending tool call aktif pada satu waktu (constraint
-- UNIQUE di bawah) -- mencerminkan UI: kartu pertanyaan pinned di atas
-- composer, tidak bisa ada dua bertumpuk.

CREATE TABLE IF NOT EXISTS public.pending_tool_calls (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  tool_name       text NOT NULL,
  state           jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pending_tool_calls_one_per_conversation UNIQUE (conversation_id)
);

CREATE INDEX IF NOT EXISTS pending_tool_calls_user_idx
  ON public.pending_tool_calls (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pending_tool_calls TO authenticated;
GRANT ALL ON public.pending_tool_calls TO service_role;

ALTER TABLE public.pending_tool_calls ENABLE ROW LEVEL SECURITY;

-- CRUD penuh, tapi hanya untuk baris milik sendiri.
DROP POLICY IF EXISTS "pending tool calls select own" ON public.pending_tool_calls;
CREATE POLICY "pending tool calls select own" ON public.pending_tool_calls
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "pending tool calls insert own" ON public.pending_tool_calls;
CREATE POLICY "pending tool calls insert own" ON public.pending_tool_calls
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "pending tool calls update own" ON public.pending_tool_calls;
CREATE POLICY "pending tool calls update own" ON public.pending_tool_calls
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "pending tool calls delete own" ON public.pending_tool_calls;
CREATE POLICY "pending tool calls delete own" ON public.pending_tool_calls
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP TRIGGER IF EXISTS pending_tool_calls_updated_at ON public.pending_tool_calls;
CREATE TRIGGER pending_tool_calls_updated_at
  BEFORE UPDATE ON public.pending_tool_calls
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
