CREATE TABLE IF NOT EXISTS public.ai_response_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id text NOT NULL,
  feedback text NOT NULL CHECK (feedback IN ('like','dislike')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, message_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_response_feedback TO authenticated;
GRANT ALL ON public.ai_response_feedback TO service_role;

ALTER TABLE public.ai_response_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own feedback select" ON public.ai_response_feedback FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own feedback insert" ON public.ai_response_feedback FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own feedback update" ON public.ai_response_feedback FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own feedback delete" ON public.ai_response_feedback FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TRIGGER ai_response_feedback_updated_at
BEFORE UPDATE ON public.ai_response_feedback
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();