-- Phase 9: memory preferensi akun lintas chat (DRAFT, belum diterapkan ke produksi).
-- Satu baris per (user, key). Nilai divalidasi allowlist di backend (otoritas key); DB menambah lapis pertahanan.
-- Tidak ada tabel ringkasan baru: ringkasan memakai conversations.running_summary / summary_upto yang sudah ada.
-- Tabel baru TIDAK otomatis memberi hak ke service_role/authenticated di proyek ini (lihat 20260920000100), jadi grant eksplisit.

create table public.account_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  preference_key text not null,
  preference_value jsonb not null,
  source_conversation_id uuid references public.conversations(id) on delete set null,
  source_message_id uuid references public.messages(id) on delete set null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint account_preferences_key_not_blank check (btrim(preference_key) <> ''),
  constraint account_preferences_key_length check (char_length(preference_key) <= 64),
  constraint account_preferences_version_min check (version >= 1),
  constraint account_preferences_value_is_string check (jsonb_typeof(preference_value) = 'string'),
  constraint account_preferences_user_key_unique unique (user_id, preference_key)
);

comment on table public.account_preferences is
  'Preferensi akun eksplisit-stabil (allowlist backend). Bukan tempat detail tugas, isi file, data sensitif, atau inferensi.';

-- Unique (user_id, preference_key) sudah menjadi indeks lookup per request dan indeks kebijakan RLS.
-- Indeks parsial untuk FK provenance agar ON DELETE SET NULL pada conversations/messages tidak memindai tabel.
create index account_preferences_source_conversation_idx
  on public.account_preferences (source_conversation_id) where source_conversation_id is not null;
create index account_preferences_source_message_idx
  on public.account_preferences (source_message_id) where source_message_id is not null;

create trigger update_account_preferences_updated_at
  before update on public.account_preferences
  for each row execute function public.update_updated_at_column();

alter table public.account_preferences enable row level security;

create policy "account_preferences select own" on public.account_preferences
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- Provenance harus milik user yang sama juga di lapis DB (FK saja tidak membuktikan kepemilikan).
create policy "account_preferences insert own" on public.account_preferences
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      source_conversation_id is null
      or exists (
        select 1 from public.conversations c
        where c.id = source_conversation_id and c.user_id = (select auth.uid())
      )
    )
    and (
      source_message_id is null
      or exists (
        select 1 from public.messages m
        join public.conversations c on c.id = m.conversation_id
        where m.id = source_message_id and c.user_id = (select auth.uid())
      )
    )
  );

create policy "account_preferences update own" on public.account_preferences
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      source_conversation_id is null
      or exists (
        select 1 from public.conversations c
        where c.id = source_conversation_id and c.user_id = (select auth.uid())
      )
    )
    and (
      source_message_id is null
      or exists (
        select 1 from public.messages m
        join public.conversations c on c.id = m.conversation_id
        where m.id = source_message_id and c.user_id = (select auth.uid())
      )
    )
  );

create policy "account_preferences delete own" on public.account_preferences
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Hak minimum. anon tidak diberi akses apa pun; service_role hanya dipakai backend (tidak pernah dikirim ke frontend).
revoke all on public.account_preferences from public, anon;
grant select, insert, update, delete on public.account_preferences to authenticated;
grant select, insert, update, delete on public.account_preferences to service_role;

-- Rollback (non-destruktif dulu): matikan AI_ACCOUNT_MEMORY di backend dan sembunyikan fitur di frontend.
-- Penghapusan tabel HANYA dengan persetujuan eksplisit dan backup:
--   drop table public.account_preferences;
