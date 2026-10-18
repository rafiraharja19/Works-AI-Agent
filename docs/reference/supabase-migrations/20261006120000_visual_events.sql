-- Mencatat peristiwa penggunaan visual tanpa isi pesan untuk evaluasi P2-2.
CREATE TABLE IF NOT EXISTS public.visual_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id text NULL CHECK (message_id IS NULL OR char_length(message_id) <= 64),
  visual_type text NOT NULL CHECK (visual_type ~ '^[a-z0-9_-]{1,40}$'),
  event text NOT NULL CHECK (event IN ('view','expand','download_png','copy','render_error','repair')),
  detail text NULL CHECK (detail IS NULL OR detail ~ '^[a-z0-9_.:-]{1,40}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS visual_events_created_at_idx
  ON public.visual_events (created_at DESC);

CREATE INDEX IF NOT EXISTS visual_events_type_event_idx
  ON public.visual_events (visual_type, event);

ALTER TABLE public.visual_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own visual events select" ON public.visual_events;
CREATE POLICY "own visual events select" ON public.visual_events
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "own visual events insert" ON public.visual_events;
CREATE POLICY "own visual events insert" ON public.visual_events
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT ON public.visual_events TO authenticated;
GRANT ALL ON public.visual_events TO service_role;

COMMENT ON TABLE public.visual_events IS
  'Mencatat hanya peristiwa penggunaan visual tanpa isi pesan untuk evaluasi kegunaan visual (P2-2); retensi disarankan 90 hari.';
