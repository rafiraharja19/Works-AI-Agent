-- R06: finalisasi ask_user menerima payload backend dengan field JSON opsional bernilai null.
-- Constraint messages_*_is_array mengharuskan SQL NULL atau JSON array; JSON null bukan SQL NULL.
-- Hilangkan hanya key bernilai JSON null sebelum memetakan payload ke kolom messages.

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
  v_message_payload jsonb := jsonb_strip_nulls(coalesce(p_message, '{}'::jsonb));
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
    p_conversation_id, 'assistant', coalesce(v_message_payload ->> 'content', ''),
    nullif(v_message_payload ->> 'model', ''), nullif(v_message_payload ->> 'route', ''),
    v_message_payload -> 'stages', v_message_payload -> 'artifacts', v_message_payload -> 'sources',
    v_message_payload -> 'web_sources', v_message_payload -> 'images', v_message_payload -> 'attachments',
    v_message_payload -> 'segments',
    coalesce(nullif(v_message_payload ->> 'response_protocol_version', '')::smallint, 1),
    nullif(v_message_payload ->> 'parent_id', '')::uuid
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

revoke all on function public.pending_tool_call_finalize(uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.pending_tool_call_finalize(uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, boolean)
  to service_role;

comment on function public.pending_tool_call_finalize(uuid, uuid, uuid, uuid, uuid, jsonb, jsonb, boolean) is
  'Finalisasi ask_user atomik; JSON null opsional dinormalisasi menjadi SQL NULL sebelum insert messages.';

-- Reversal (manual, bila diperlukan): terapkan kembali definisi fungsi dari
-- 20261010095450_pending_tool_call_generation_fencing.sql.
