-- Temuan audit H2: backend mempercayai state untuk model, system_instruction,
-- contents dan max_output_tokens, sehingga klien tidak boleh menulis state sendiri.
-- Frontend hanya memakai SELECT/DELETE; INSERT/UPDATE dilakukan oleh backend.
-- Hak akses SELECT/DELETE dan service_role tetap mengikuti migrasi asal.

REVOKE INSERT, UPDATE ON public.pending_tool_calls FROM anon, authenticated;

DROP POLICY IF EXISTS "pending tool calls insert own" ON public.pending_tool_calls;
DROP POLICY IF EXISTS "pending tool calls update own" ON public.pending_tool_calls;

/*
Reversal (hanya dokumentasi, tidak dijalankan):
GRANT INSERT, UPDATE ON public.pending_tool_calls TO authenticated;

CREATE POLICY "pending tool calls insert own" ON public.pending_tool_calls
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pending tool calls update own" ON public.pending_tool_calls
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
*/
