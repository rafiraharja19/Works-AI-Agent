-- R02: generation/fencing untuk checkpoint ask_user_question.
--
-- Semua mutasi checkpoint baru berjalan melalui RPC service_role. Setiap
-- replacement membuat id baru; id itu sendiri adalah generation yang dikirim
-- ke kartu FE. Fungsi mengunci conversations lebih dahulu lalu checkpoint agar
-- re-pause/finalisasi tidak dapat menimpa generation atau cabang yang lebih baru.

create table if not exists public.pending_tool_call_receipts (
  pending_id uuid not null,
  attempt_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (pending_id, attempt_id)
);

create index if not exists pending_tool_call_receipts_user_pending_idx
  on public.pending_tool_call_receipts (user_id, pending_id, created_at desc);

alter table public.pending_tool_call_receipts enable row level security;
revoke all on public.pending_tool_call_receipts from anon, authenticated;
grant all on public.pending_tool_call_receipts to service_role;

create or replace function public.pending_tool_call_claim(
  p_user_id uuid,
  p_conversation_id uuid,
  p_pending_id uuid,
  p_expected_parent uuid default null,
  p_expected_leaf uuid default null,
  p_lease_seconds integer default 300
)
returns table (
  outcome text,
  id uuid,
  conversation_id uuid,
  tool_name text,
  state jsonb,
  attempt_id uuid,
  lease_expires_at timestamptz,
  receipt jsonb
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pending public.pending_tool_calls%rowtype;
  v_receipt jsonb;
  v_attempt uuid := gen_random_uuid();
  v_active_leaf uuid;
begin
  select r.response into v_receipt
  from public.pending_tool_call_receipts r
  where r.pending_id = p_pending_id
    and r.user_id = p_user_id
    and r.conversation_id = p_conversation_id
  order by r.created_at desc
  limit 1;
  if v_receipt is not null then
    return query select 'finalized', null::uuid, p_conversation_id, null::text,
      null::jsonb, null::uuid, null::timestamptz, v_receipt;
    return;
  end if;

  select c.active_leaf_id into v_active_leaf from public.conversations c
  where c.id = p_conversation_id and c.user_id = p_user_id
  for update;
  if not found then
    return query select 'not_found', null::uuid, null::uuid, null::text,
      null::jsonb, null::uuid, null::timestamptz, null::jsonb;
    return;
  end if;
  if p_expected_leaf is not null and v_active_leaf is distinct from p_expected_leaf then
    return query select 'branch_changed', null::uuid, p_conversation_id, null::text,
      null::jsonb, null::uuid, null::timestamptz, null::jsonb;
    return;
  end if;

  select * into v_pending from public.pending_tool_calls p
  where p.id = p_pending_id and p.user_id = p_user_id and p.conversation_id = p_conversation_id
  for update;
  if not found then
    return query select 'not_found', null::uuid, null::uuid, null::text,
      null::jsonb, null::uuid, null::timestamptz, null::jsonb;
    return;
  end if;
  if p_expected_parent is not null and (
    v_pending.state ->> 'tree_parent_id' is distinct from p_expected_parent::text
    or v_pending.state ->> 'tree_expected_leaf_id' is distinct from p_expected_leaf::text
  ) then
    return query select 'branch_changed', v_pending.id, v_pending.conversation_id, v_pending.tool_name,
      v_pending.state, v_pending.attempt_id, v_pending.lease_expires_at, null::jsonb;
    return;
  end if;
  if v_pending.status = 'running' and v_pending.lease_expires_at is not null and v_pending.lease_expires_at >= now() then
    return query select 'running', v_pending.id, v_pending.conversation_id, v_pending.tool_name,
      v_pending.state, v_pending.attempt_id, v_pending.lease_expires_at, null::jsonb;
    return;
  end if;

  update public.pending_tool_calls p
  set status = 'running', attempt_id = v_attempt,
      lease_expires_at = now() + make_interval(secs => greatest(30, least(p_lease_seconds, 3600)))
  where p.id = v_pending.id
  returning * into v_pending;
  return query select 'claimed', v_pending.id, v_pending.conversation_id, v_pending.tool_name,
    v_pending.state, v_pending.attempt_id, v_pending.lease_expires_at, null::jsonb;
end;
$$;

create or replace function public.pending_tool_call_replace(
  p_user_id uuid,
  p_conversation_id uuid,
  p_tool_name text,
  p_state jsonb,
  p_questions jsonb,
  p_expected_pending_id uuid default null,
  p_attempt_id uuid default null,
  p_expected_parent uuid default null,
  p_expected_leaf uuid default null
)
returns table (outcome text, id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pending public.pending_tool_calls%rowtype;
  v_new_id uuid := gen_random_uuid();
begin
  perform 1 from public.conversations c
  where c.id = p_conversation_id and c.user_id = p_user_id
    and (p_expected_leaf is null or c.active_leaf_id is not distinct from p_expected_leaf)
  for update;
  if not found then
    return query select 'branch_changed', null::uuid;
    return;
  end if;
  select * into v_pending from public.pending_tool_calls p
  where p.conversation_id = p_conversation_id
  for update;

  if p_expected_pending_id is null then
    if v_pending.id is not null then
      return query select 'generation_exists', v_pending.id;
      return;
    end if;
    insert into public.pending_tool_calls (
      id, user_id, conversation_id, tool_name, state, questions, status, attempt_id, lease_expires_at
    ) values (
      v_new_id, p_user_id, p_conversation_id, p_tool_name, p_state, p_questions, 'pending', null, null
    );
  else
    if v_pending.id is distinct from p_expected_pending_id
      or v_pending.user_id is distinct from p_user_id
      or v_pending.attempt_id is distinct from p_attempt_id
      or v_pending.status <> 'running'
      or v_pending.lease_expires_at is null
      or v_pending.lease_expires_at < now() then
      return query select 'stale', null::uuid;
      return;
    end if;
    update public.pending_tool_calls p
    set id = v_new_id, tool_name = p_tool_name, state = p_state, questions = p_questions,
        status = 'pending', attempt_id = null, lease_expires_at = null
    where p.id = v_pending.id;
  end if;

  update public.conversations c
  set ai_status = 'awaiting_input', unread = false
  where c.id = p_conversation_id and c.user_id = p_user_id;
  return query select 'replaced', v_new_id;
end;
$$;

create or replace function public.pending_tool_call_release(
  p_user_id uuid,
  p_conversation_id uuid,
  p_pending_id uuid,
  p_attempt_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_released boolean;
begin
  perform 1 from public.conversations c
  where c.id = p_conversation_id and c.user_id = p_user_id for update;
  if not found then return false; end if;
  update public.pending_tool_calls p
  set status = 'pending', attempt_id = null, lease_expires_at = null
  where p.id = p_pending_id and p.user_id = p_user_id and p.conversation_id = p_conversation_id
    and p.attempt_id = p_attempt_id and p.status = 'running'
  returning true into v_released;
  if coalesce(v_released, false) then
    update public.conversations c set ai_status = 'awaiting_input', unread = false where c.id = p_conversation_id;
  end if;
  return coalesce(v_released, false);
end;
$$;

create or replace function public.pending_tool_call_finalize(
  p_user_id uuid,
  p_conversation_id uuid,
  p_pending_id uuid,
  p_attempt_id uuid,
  p_expected_leaf uuid,
  p_message jsonb,
  p_receipt jsonb,
  p_unread boolean default true
)
returns table (outcome text, message_id uuid, receipt jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pending public.pending_tool_calls%rowtype;
  v_message_id uuid;
  v_existing jsonb;
begin
  select r.response into v_existing from public.pending_tool_call_receipts r
  where r.pending_id = p_pending_id
    and r.user_id = p_user_id
    and r.conversation_id = p_conversation_id
  order by r.created_at desc limit 1;
  if v_existing is not null then
    return query select 'finalized', null::uuid, v_existing;
    return;
  end if;

  perform 1 from public.conversations c
  where c.id = p_conversation_id and c.user_id = p_user_id
    and (p_expected_leaf is null or c.active_leaf_id is not distinct from p_expected_leaf)
  for update;
  if not found then
    return query select 'stale', null::uuid, null::jsonb;
    return;
  end if;
  select * into v_pending from public.pending_tool_calls p
  where p.id = p_pending_id and p.user_id = p_user_id and p.conversation_id = p_conversation_id
  for update;
  if not found or v_pending.attempt_id is distinct from p_attempt_id
    or v_pending.status <> 'running' or v_pending.lease_expires_at is null
    or v_pending.lease_expires_at < now() then
    return query select 'stale', null::uuid, null::jsonb;
    return;
  end if;

  insert into public.messages (
    conversation_id, role, content, model, route, stages, artifacts, sources, web_sources, images,
    attachments, segments, response_protocol_version, parent_id
  ) values (
    p_conversation_id, 'assistant', coalesce(p_message ->> 'content', ''),
    nullif(p_message ->> 'model', ''), nullif(p_message ->> 'route', ''),
    p_message -> 'stages', p_message -> 'artifacts', p_message -> 'sources', p_message -> 'web_sources',
    p_message -> 'images', p_message -> 'attachments', p_message -> 'segments',
    coalesce(nullif(p_message ->> 'response_protocol_version', '')::smallint, 1),
    nullif(p_message ->> 'parent_id', '')::uuid
  ) returning id into v_message_id;

  if p_expected_leaf is not null then
    update public.conversations c set active_leaf_id = v_message_id
    where c.id = p_conversation_id and c.active_leaf_id is not distinct from p_expected_leaf;
    if not found then
      raise exception using errcode = 'P0001', message = 'pending finalize leaf changed';
    end if;
  end if;
  p_receipt := jsonb_set(p_receipt, '{message_id}', to_jsonb(v_message_id), true);
  insert into public.pending_tool_call_receipts (
    pending_id, attempt_id, user_id, conversation_id, message_id, response
  ) values (p_pending_id, p_attempt_id, p_user_id, p_conversation_id, v_message_id, p_receipt);
  delete from public.pending_tool_calls p where p.id = p_pending_id;
  update public.conversations c
  set ai_status = 'idle', unread = p_unread, last_message_at = now()
  where c.id = p_conversation_id and c.user_id = p_user_id;
  return query select 'finalized', v_message_id, p_receipt;
end;
$$;

revoke all on function public.pending_tool_call_claim(uuid, uuid, uuid, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.pending_tool_call_replace(uuid, uuid, text, jsonb, jsonb, uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.pending_tool_call_release(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.pending_tool_call_finalize(uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.pending_tool_call_claim(uuid, uuid, uuid, uuid, uuid, integer) to service_role;
grant execute on function public.pending_tool_call_replace(uuid, uuid, text, jsonb, jsonb, uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.pending_tool_call_release(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.pending_tool_call_finalize(uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, boolean) to service_role;

comment on table public.pending_tool_call_receipts is
  'Receipt finalisasi checkpoint ask_user untuk replay setelah respons HTTP putus; hanya service_role.';
