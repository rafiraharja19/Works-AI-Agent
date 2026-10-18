-- Migration: AI chat persistence — conversations + messages
--
-- Riwayat percakapan TasKU Buddy dipindah dari localStorage (TTL 5 jam) ke
-- Supabase. `conversations` = satu percakapan milik satu user; `messages` =
-- giliran user/assistant termasuk payload artifact & metadata Activity strip.
-- Backend AI (service-role) menulis pesan assistant + membaca histori; browser
-- (authenticated, lewat RLS) menulis pesan user & mengelola percakapannya
-- sendiri. Mode incognito TIDAK menulis baris apa pun (ditangani di frontend).

CREATE TABLE IF NOT EXISTS public.conversations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title           text,
  archived        boolean NOT NULL DEFAULT false,
  running_summary text,
  summary_upto    timestamptz,
  last_message_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conversations_user_updated_idx
  ON public.conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role            text NOT NULL CHECK (role IN ('user', 'assistant')),
  content         text NOT NULL DEFAULT '',
  artifact        jsonb,
  stages          jsonb,
  image_url       text,
  attachments     jsonb,
  model           text,
  route           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON public.messages (conversation_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;
GRANT ALL ON public.conversations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;
GRANT ALL ON public.messages TO service_role;

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- conversations: pemilik penuh atas percakapannya sendiri
DROP POLICY IF EXISTS "own conversations select" ON public.conversations;
CREATE POLICY "own conversations select" ON public.conversations
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "own conversations insert" ON public.conversations;
CREATE POLICY "own conversations insert" ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "own conversations update" ON public.conversations;
CREATE POLICY "own conversations update" ON public.conversations
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "own conversations delete" ON public.conversations;
CREATE POLICY "own conversations delete" ON public.conversations
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- messages: akses lewat kepemilikan conversation induknya
DROP POLICY IF EXISTS "own messages select" ON public.messages;
CREATE POLICY "own messages select" ON public.messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "own messages insert" ON public.messages;
CREATE POLICY "own messages insert" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "own messages update" ON public.messages;
CREATE POLICY "own messages update" ON public.messages
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "own messages delete" ON public.messages;
CREATE POLICY "own messages delete" ON public.messages
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
    )
  );

DROP TRIGGER IF EXISTS conversations_updated_at ON public.conversations;
CREATE TRIGGER conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
