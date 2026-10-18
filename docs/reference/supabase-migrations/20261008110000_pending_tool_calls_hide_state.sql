-- Phase 271 (langkah B): klien tidak lagi boleh membaca `state` (system prompt, riwayat model, thought signature).
-- Prasyarat operasional: backend yang mengisi `questions` dan frontend yang membaca `questions` sudah live
-- (frontend lama membaca `state` dan akan gagal memulihkan kartu pertanyaan sampai diperbarui).
-- Hak DELETE klien tetap (membatalkan pertanyaan); service_role tidak terpengaruh.

revoke select on table public.pending_tool_calls from anon, authenticated;
grant select (id, conversation_id, tool_name, questions, created_at) on table public.pending_tool_calls to authenticated;

/*
Reversal (hanya dokumentasi, tidak dijalankan):
revoke select (id, conversation_id, tool_name, questions, created_at) on table public.pending_tool_calls from authenticated;
grant select on table public.pending_tool_calls to authenticated;
*/
