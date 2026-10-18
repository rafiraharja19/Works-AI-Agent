-- Fase 6: siklus hidup lampiran chat (DRAFT, belum diterapkan).
-- Masalah: FK `conversation_id ... on delete cascade` menghapus baris `chat_files` saat percakapan dihapus,
-- sehingga blob di bucket `chat-uploads` menjadi yatim (tidak ada lagi baris yang menunjuk path-nya).
-- Solusi: FK menjadi `set null` dan trigger BEFORE DELETE menandai baris `deleted`; penyapu backend
-- (chat_files_sweeper.py) lalu menghapus blob lewat Storage API dan baru menghapus barisnya.

alter table public.chat_files drop constraint chat_files_conversation_id_fkey;
alter table public.chat_files
  add constraint chat_files_conversation_id_fkey
  foreign key (conversation_id) references public.conversations(id) on delete set null;

create or replace function public.mark_chat_files_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chat_files set status = 'deleted' where conversation_id = old.id;
  return old;
end;
$$;

revoke all on function public.mark_chat_files_deleted() from public, anon, authenticated;

create trigger conversations_mark_chat_files_deleted
  before delete on public.conversations
  for each row execute function public.mark_chat_files_deleted();

-- Pengguna tidak boleh melihat lampiran yang sudah ditandai dihapus/kedaluwarsa lewat API.
drop policy "chat_files select own" on public.chat_files;
create policy "chat_files select own" on public.chat_files
  for select to authenticated using (user_id = (select auth.uid()) and status <> 'deleted');
