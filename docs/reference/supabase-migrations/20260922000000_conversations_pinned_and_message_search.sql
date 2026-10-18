-- Phase 7: pin percakapan dan fondasi full-text search pesan.
-- `simple` dipakai karena konten chat dapat mencampur Bahasa Indonesia dan Inggris.

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS conversations_user_pinned_idx
  ON public.conversations (user_id, pinned)
  WHERE pinned = true;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS content_tsv tsvector
  GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content, ''))) STORED;

CREATE INDEX IF NOT EXISTS messages_content_tsv_idx
  ON public.messages USING GIN (content_tsv);

CREATE OR REPLACE FUNCTION public.search_messages(
  p_query text,
  p_limit int DEFAULT 20
)
RETURNS TABLE (
  conversation_id uuid,
  message_id uuid,
  title text,
  content text,
  rank real,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT
    m.conversation_id,
    m.id AS message_id,
    c.title,
    m.content,
    ts_rank(m.content_tsv, plainto_tsquery('simple', p_query))::real AS rank,
    m.created_at
  FROM public.messages AS m
  JOIN public.conversations AS c ON c.id = m.conversation_id
  WHERE c.user_id = auth.uid()
    AND m.content_tsv @@ plainto_tsquery('simple', p_query)
  ORDER BY ts_rank(m.content_tsv, plainto_tsquery('simple', p_query)) DESC
  LIMIT p_limit;
$$;

GRANT EXECUTE ON FUNCTION public.search_messages(text, int) TO authenticated;
