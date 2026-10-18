-- Phase 301: Mode Explain (kartu penjelas di samping jawaban) dan Side Chat (/btw) yang di-pin.
--
-- Aditif dan idempotent. Catatan Explain disimpan di tabel TERPISAH (bukan kolom `messages`) agar
-- `conversation_active_path` dan RPC finalize pesan tidak perlu diubah. Penulisan hanya oleh
-- backend (service_role); browser hanya membaca (explain) atau membaca+menghapus (side chat).
--
-- Reversal (komentar): drop table public.side_chats; drop table public.message_explain_notes;

create table if not exists public.message_explain_notes (
  message_id uuid primary key references public.messages(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  -- [{id, block_index, anchor_quote, kind: reason|fun_fact|code_breakdown|context, title, body}]
  notes      jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint message_explain_notes_array check (jsonb_typeof(notes) = 'array'),
  constraint message_explain_notes_size check (pg_column_size(notes) <= 65536)
);

create index if not exists message_explain_notes_user_idx
  on public.message_explain_notes (user_id);

alter table public.message_explain_notes enable row level security;

revoke all on public.message_explain_notes from anon, authenticated;
grant select on public.message_explain_notes to authenticated;
grant all on public.message_explain_notes to service_role;

drop policy if exists "own explain notes select" on public.message_explain_notes;
create policy "own explain notes select" on public.message_explain_notes
  for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.side_chats (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  conversation_id   uuid not null references public.conversations(id) on delete cascade,
  -- jawaban asisten yang menjadi konteks saat /btw dibuka
  anchor_message_id uuid not null references public.messages(id) on delete cascade,
  -- [{role: user|assistant, content, created_at}]
  messages          jsonb not null default '[]'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint side_chats_one_per_conversation unique (user_id, conversation_id),
  constraint side_chats_messages_array check (jsonb_typeof(messages) = 'array'),
  constraint side_chats_messages_size check (pg_column_size(messages) <= 524288)
);

create index if not exists side_chats_conversation_idx on public.side_chats (conversation_id);

alter table public.side_chats enable row level security;

revoke all on public.side_chats from anon, authenticated;
grant select, delete on public.side_chats to authenticated;
grant all on public.side_chats to service_role;

drop policy if exists "own side chats select" on public.side_chats;
create policy "own side chats select" on public.side_chats
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "own side chats delete" on public.side_chats;
create policy "own side chats delete" on public.side_chats
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop trigger if exists side_chats_updated_at on public.side_chats;
create trigger side_chats_updated_at
  before update on public.side_chats
  for each row execute function public.update_updated_at_column();
