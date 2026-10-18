-- Phase 292 / 282-BE: pohon percakapan. Aditif dan aman dijalankan ulang.
--
-- `parent_id` selalu disertai `conversation_id` pada FK komposit: pesan dari
-- percakapan lain tidak dapat menjadi induk, bahkan bila penulis aplikasi salah.
-- `advance_active_leaf` sengaja hanya dapat dieksekusi service_role. Backend
-- telah memverifikasi pemilik sebelum RPC; grant ini mencegah klien memakai CAS
-- untuk memindahkan daun aktif di luar endpoint yang tervalidasi.

alter table public.messages
  add column if not exists parent_id uuid;

alter table public.conversations
  add column if not exists active_leaf_id uuid,
  add column if not exists summary_leaf_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.messages'::regclass
      and conname = 'messages_id_conversation_id_key'
  ) then
    alter table public.messages
      add constraint messages_id_conversation_id_key unique (id, conversation_id);
  end if;
end $$;

-- Backfill hanya mengisi nilai NULL. Urutan stabil oleh created_at lalu UUID.
with ordered as (
  select
    id,
    lag(id) over (partition by conversation_id order by created_at, id) as previous_id
  from public.messages
)
update public.messages as message
set parent_id = ordered.previous_id
from ordered
where message.id = ordered.id
  and message.parent_id is null
  and ordered.previous_id is not null;

with leaves as (
  select distinct on (conversation_id) conversation_id, id
  from public.messages
  order by conversation_id, created_at desc, id desc
)
update public.conversations as conversation
set active_leaf_id = leaves.id
from leaves
where conversation.id = leaves.conversation_id
  and conversation.active_leaf_id is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.messages'::regclass
      and conname = 'messages_parent_same_conversation_fkey'
  ) then
    alter table public.messages
      add constraint messages_parent_same_conversation_fkey
      foreign key (parent_id, conversation_id)
      references public.messages (id, conversation_id)
      on delete cascade;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.conversations'::regclass
      and conname = 'conversations_active_leaf_same_conversation_fkey'
  ) then
    alter table public.conversations
      add constraint conversations_active_leaf_same_conversation_fkey
      foreign key (active_leaf_id, id)
      references public.messages (id, conversation_id)
      on delete set null (active_leaf_id);
  end if;
end $$;

create index if not exists messages_conversation_parent_created_idx
  on public.messages (conversation_id, parent_id, created_at, id);

create or replace function public.conversation_active_path(p_conversation_id uuid)
returns table (
  id uuid,
  conversation_id uuid,
  parent_id uuid,
  role text,
  content text,
  artifacts jsonb,
  segments jsonb,
  web_sources jsonb,
  response_protocol_version smallint,
  created_at timestamptz,
  sibling_index integer,
  sibling_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive owned_conversation as (
    select c.id, c.active_leaf_id
    from public.conversations as c
    where c.id = p_conversation_id
      and (c.user_id = auth.uid() or auth.role() = 'service_role')
  ), path as (
    select m.*, 1 as depth
    from public.messages as m
    join owned_conversation as c
      on c.id = m.conversation_id and c.active_leaf_id = m.id
    union all
    select parent.*, path.depth + 1
    from public.messages as parent
    join path
      on parent.id = path.parent_id
     and parent.conversation_id = path.conversation_id
    where path.depth < 5000
  )
  select
    path.id,
    path.conversation_id,
    path.parent_id,
    path.role,
    path.content,
    path.artifacts,
    path.segments,
    path.web_sources,
    path.response_protocol_version,
    path.created_at,
    -- Saudara dihitung dari SEMUA pesan percakapan (bukan hanya baris di jalur): node jalur selalu satu-satunya di jalurnya.
    (
      select count(*)
      from public.messages as s
      where s.conversation_id = path.conversation_id
        and s.parent_id is not distinct from path.parent_id
        and (s.created_at, s.id) <= (path.created_at, path.id)
    )::integer as sibling_index,
    (
      select count(*)
      from public.messages as s
      where s.conversation_id = path.conversation_id
        and s.parent_id is not distinct from path.parent_id
    )::integer as sibling_count
  from path
  order by path.depth desc;
$$;

create or replace function public.set_active_branch(p_conversation_id uuid, p_message_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  selected_leaf uuid;
begin
  -- RLS-authenticated calls must own the conversation. service_role is allowed
  -- for the backend only after its explicit get_owned_message pre-check.
  if not exists (
    select 1
    from public.conversations as c
    where c.id = p_conversation_id
      and (c.user_id = auth.uid() or auth.role() = 'service_role')
  ) then
    return null;
  end if;
  if not exists (
    select 1 from public.messages as m
    where m.id = p_message_id and m.conversation_id = p_conversation_id
  ) then
    return null;
  end if;

  with recursive subtree as (
    select m.id, m.conversation_id, m.created_at
    from public.messages as m
    where m.id = p_message_id and m.conversation_id = p_conversation_id
    union all
    select child.id, child.conversation_id, child.created_at
    from public.messages as child
    join subtree on child.parent_id = subtree.id
      and child.conversation_id = subtree.conversation_id
  ), leaves as (
    select subtree.*
    from subtree
    where not exists (
      select 1 from public.messages as child
      where child.conversation_id = subtree.conversation_id
        and child.parent_id = subtree.id
    )
  )
  select id into selected_leaf
  from leaves
  order by created_at desc, id desc
  limit 1;

  update public.conversations
  set active_leaf_id = selected_leaf
  where id = p_conversation_id;
  return selected_leaf;
end;
$$;

create or replace function public.advance_active_leaf(
  p_conversation_id uuid,
  p_expected uuid,
  p_new uuid
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  advanced boolean;
begin
  -- CAS mengikat daun aktif yang diamati pada awal giliran. Validasi FK
  -- komposit sudah menjamin p_new milik percakapan yang sama; p_new boleh
  -- menjadi saudara p_expected (regenerate/edit), bukan hanya anak langsung.
  update public.conversations as c
  set active_leaf_id = p_new
  where c.id = p_conversation_id
    and c.active_leaf_id is not distinct from p_expected
    and exists (
      select 1 from public.messages as m
      where m.id = p_new and m.conversation_id = p_conversation_id
    )
  returning true into advanced;
  return coalesce(advanced, false);
end;
$$;

revoke all on function public.conversation_active_path(uuid) from public, anon;
revoke all on function public.set_active_branch(uuid, uuid) from public, anon;
grant execute on function public.conversation_active_path(uuid) to authenticated, service_role;
grant execute on function public.set_active_branch(uuid, uuid) to authenticated, service_role;

revoke all on function public.advance_active_leaf(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.advance_active_leaf(uuid, uuid, uuid) to service_role;

comment on column public.messages.parent_id is
  'Induk pesan dalam percakapan yang sama; FK komposit mencegah graf lintas percakapan.';
comment on column public.conversations.active_leaf_id is
  'Daun cabang aktif; digerakkan CAS oleh backend agar stream lama tidak merebut cabang baru.';
comment on column public.conversations.summary_leaf_id is
  'Daun terakhir yang tercakup running_summary; ringkasan hanya sah bila leaf ini berada di jalur aktif.';
