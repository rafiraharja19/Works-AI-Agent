-- Phase 284 M1 (audit Codex AUD-001): checkpoint ask_user tahan gagal.
-- Sebelumnya backend mengklaim baris jeda dengan DELETE sebelum validasi dan sebelum model berhasil, sehingga kegagalan di tengah
-- menghilangkan kartu pertanyaan secara permanen. Sekarang klaim = UPDATE atomik pending -> running dengan attempt_id + lease;
-- baris baru dihapus setelah jawaban tersimpan, dan dikembalikan ke pending bila gagal (fencing lewat attempt_id).
-- Kolom baru TIDAK diberikan ke klien: grant SELECT kolom dari migrasi 20261008110000 tetap (id, conversation_id, tool_name,
-- questions, created_at); tulis tetap hanya service_role (migrasi 20261007120000).

alter table public.pending_tool_calls
  add column if not exists status text not null default 'pending',
  add column if not exists attempt_id uuid,
  add column if not exists lease_expires_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'pending_tool_calls_status_check' and conrelid = 'public.pending_tool_calls'::regclass
  ) then
    alter table public.pending_tool_calls
      add constraint pending_tool_calls_status_check check (status in ('pending', 'running'));
  end if;
end $$;

/*
Reversal (hanya dokumentasi, tidak dijalankan):
alter table public.pending_tool_calls drop constraint if exists pending_tool_calls_status_check;
alter table public.pending_tool_calls drop column if exists lease_expires_at, drop column if exists attempt_id,
  drop column if exists status;
*/
