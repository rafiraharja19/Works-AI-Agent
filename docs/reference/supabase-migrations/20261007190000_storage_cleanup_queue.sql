-- Phase 262: catat blob yang perlu dibersihkan saat metadata chat_files terhapus.
-- Penyapu backend menguras antrean lewat Storage API, termasuk setelah kaskade hapus akun.
create table if not exists public.storage_cleanup_queue (
  id bigint generated always as identity primary key,
  bucket_id text not null,
  storage_path text not null,
  reason text not null,
  enqueued_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text,
  unique (bucket_id, storage_path)
);

-- Antrean hanya diakses backend; tidak ada policy untuk klien.
alter table public.storage_cleanup_queue enable row level security;
revoke all on table public.storage_cleanup_queue from anon, authenticated;
grant select, insert, update, delete on table public.storage_cleanup_queue to service_role;

create index if not exists storage_cleanup_queue_enqueued_at_idx
  on public.storage_cleanup_queue (enqueued_at);

-- Hak pemilik fungsi memungkinkan DELETE pengguna tetap mencatat antrean yang tertutup bagi klien.
create or replace function public.enqueue_chat_file_blob_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Status expired dilewati karena blob sudah dihapus penyapu; path NULL tidak menunjuk blob.
  if old.storage_path is not null and old.status in ('stored', 'deleted') then
    insert into public.storage_cleanup_queue (bucket_id, storage_path, reason)
    values ('chat-uploads', old.storage_path, 'chat_files_row_deleted')
    on conflict (bucket_id, storage_path) do nothing;
  end if;

  return old;
end;
$$;

revoke all on function public.enqueue_chat_file_blob_cleanup() from public, anon, authenticated;

drop trigger if exists chat_files_enqueue_blob_cleanup on public.chat_files;
create trigger chat_files_enqueue_blob_cleanup
  after delete on public.chat_files
  for each row execute function public.enqueue_chat_file_blob_cleanup();

-- Reversal: perintah berikut hanya komentar; kuras antrean sebelum menghapusnya.
-- drop trigger if exists chat_files_enqueue_blob_cleanup on public.chat_files;
-- drop function if exists public.enqueue_chat_file_blob_cleanup();
-- drop table if exists public.storage_cleanup_queue;
