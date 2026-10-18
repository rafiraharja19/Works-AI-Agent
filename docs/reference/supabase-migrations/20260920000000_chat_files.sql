-- Fase 4: penyimpanan lampiran chat (DRAFT, belum diterapkan ke produksi).
-- Bucket privat `chat-uploads` (path: <user_id>/<conversation_id>/<file_id>) + tabel metadata `chat_files`.
-- Backend (service role) menulis blob dan baris; pengguna hanya BACA miliknya lewat signed URL.
-- Penghapusan blob dilakukan lewat Storage API oleh penyapu (bukan SQL langsung).

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-uploads', 'chat-uploads', false, 2 * 1024 * 1024)  -- batas simpan 2 MB per file
on conflict (id) do nothing;

create policy "chat-uploads read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create table public.chat_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  message_id uuid references public.messages(id) on delete set null,
  name text not null,
  mime_type text,
  size bigint not null check (size >= 0),
  content_hash text,                 -- disiapkan untuk dedup per pengguna (belum dipakai)
  storage_path text,                 -- null bila tidak disimpan (2-10 MB atau incognito)
  status text not null default 'stored' check (status in ('stored', 'expired', 'deleted')),
  digest text,                       -- ringkasan asinkron (Fase 7)
  gemini_uri text,
  gemini_uri_expires_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

create index chat_files_user_idx on public.chat_files (user_id, status);
create index chat_files_conversation_idx on public.chat_files (conversation_id);
create index chat_files_expiry_idx on public.chat_files (expires_at) where status = 'stored';
create index chat_files_hash_idx on public.chat_files (user_id, content_hash) where content_hash is not null;

alter table public.chat_files enable row level security;

-- Pengguna hanya melihat/menghapus miliknya; tulis hanya lewat backend (service role melewati RLS).
create policy "chat_files select own" on public.chat_files
  for select to authenticated using (user_id = (select auth.uid()));
create policy "chat_files delete own" on public.chat_files
  for delete to authenticated using (user_id = (select auth.uid()));

-- pg_cron/pg_net TIDAK dipasang di sini: penyapu harian (Fase 6) diputuskan terpisah.
