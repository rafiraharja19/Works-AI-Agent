-- R06: samakan state machine database dengan seluruh tahap durable Phase 294.
-- Sebelumnya constraint/RPC Phase 293 hanya mengenal planning/searching/
-- reading/synthesizing, sehingga checkpoint pertama ke `noting` gagal.

alter table public.research_jobs
  drop constraint if exists research_jobs_status_check;
alter table public.research_jobs
  add constraint research_jobs_status_check check (status in (
    'queued', 'planning', 'searching', 'reading', 'noting', 'reconciling',
    'synthesizing', 'quality', 'persisting', 'done', 'failed', 'cancelled'
  ));

create or replace function public.research_job_create(
  p_user_id uuid,
  p_conversation_id uuid,
  p_request_message_id uuid,
  p_query text,
  p_options jsonb,
  p_idempotency_key text,
  p_max_active integer,
  p_budget jsonb default '{}'::jsonb
)
returns public.research_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.research_jobs%rowtype;
  v_active_count integer;
begin
  if p_user_id is null
     or p_conversation_id is null
     or p_query is null
     or char_length(btrim(p_query)) not between 1 and 12000
     or p_idempotency_key is null
     or char_length(p_idempotency_key) not between 1 and 256
     or p_max_active is null
     or p_max_active not between 1 and 100 then
    raise exception 'argumen research job tidak valid' using errcode = '22023';
  end if;

  perform 1 from auth.users where id = p_user_id for update;
  if not found then
    raise exception 'pengguna research job tidak ditemukan' using errcode = '23503';
  end if;

  select * into v_job
  from public.research_jobs
  where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return v_job;
  end if;

  if not exists (
    select 1 from public.conversations as c
    where c.id = p_conversation_id and c.user_id = p_user_id
  ) then
    raise exception 'conversation bukan milik pengguna' using errcode = '23503';
  end if;
  if p_request_message_id is not null and not exists (
    select 1 from public.messages as m
    where m.id = p_request_message_id and m.conversation_id = p_conversation_id
  ) then
    raise exception 'request message bukan milik conversation' using errcode = '23503';
  end if;

  select count(*) into v_active_count
  from public.research_jobs
  where user_id = p_user_id
    and status not in ('done', 'failed', 'cancelled');
  if v_active_count >= p_max_active then
    raise exception 'batas job riset aktif tercapai' using errcode = '23514';
  end if;

  insert into public.research_jobs (
    user_id, conversation_id, request_message_id, query, options, idempotency_key, budget
  ) values (
    p_user_id, p_conversation_id, p_request_message_id, p_query,
    coalesce(p_options, '{}'::jsonb), p_idempotency_key, coalesce(p_budget, '{}'::jsonb)
  ) returning * into v_job;
  return v_job;
end;
$$;

create or replace function public.research_job_claim(
  p_owner text,
  p_lease_seconds integer,
  p_global_concurrency integer default 2
)
returns setof public.research_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.research_jobs%rowtype;
  v_leased_count integer;
begin
  if p_owner is null or char_length(p_owner) not between 1 and 128
     or p_lease_seconds is null or p_lease_seconds not between 1 and 3600 then
    raise exception 'argumen lease research job tidak valid' using errcode = '22023';
  end if;
  if p_global_concurrency is null or p_global_concurrency not between 1 and 100 then
    raise exception 'batas global research job tidak valid' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('research_job_claim', 0));
  select count(*) into v_leased_count
  from public.research_jobs
  where status not in ('done', 'failed', 'cancelled')
    and not cancel_requested
    and lease_expires_at > now();
  if v_leased_count >= p_global_concurrency then
    return;
  end if;

  select * into v_job
  from public.research_jobs
  where status not in ('done', 'failed', 'cancelled')
    and not cancel_requested
    and (lease_expires_at is null or lease_expires_at <= now())
    and (
      select count(*)
      from public.research_jobs as per_user
      where per_user.user_id = research_jobs.user_id
        and per_user.status not in ('done', 'failed', 'cancelled')
    ) <= 2
  order by created_at, id
  for update skip locked
  limit 1;
  if not found then
    return;
  end if;

  update public.research_jobs
  set fence = fence + 1,
      attempt = attempt + 1,
      lease_owner = p_owner,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      heartbeat_at = now()
  where id = v_job.id
  returning * into v_job;
  return next v_job;
end;
$$;

create or replace function public.research_job_heartbeat(
  p_id uuid,
  p_fence bigint,
  p_lease_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated boolean;
begin
  if p_id is null or p_fence is null or p_fence < 1
     or p_lease_seconds is null or p_lease_seconds not between 1 and 3600 then
    raise exception 'argumen heartbeat research job tidak valid' using errcode = '22023';
  end if;

  update public.research_jobs
  set lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      heartbeat_at = now()
  where id = p_id
    and fence = p_fence
    and status not in ('done', 'failed', 'cancelled')
    and not cancel_requested
    and lease_owner is not null
    and lease_expires_at > now()
  returning true into v_updated;
  return coalesce(v_updated, false);
end;
$$;

create or replace function public.research_job_checkpoint(
  p_id uuid,
  p_fence bigint,
  p_status text,
  p_checkpoint jsonb,
  p_progress jsonb,
  p_budget jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated boolean;
begin
  if p_id is null or p_fence is null or p_fence < 1
     or p_status not in (
       'planning', 'searching', 'reading', 'noting', 'reconciling',
       'synthesizing', 'quality', 'persisting'
     ) then
    raise exception 'argumen checkpoint research job tidak valid' using errcode = '22023';
  end if;

  update public.research_jobs
  set status = p_status,
      checkpoint = coalesce(p_checkpoint, checkpoint),
      progress = coalesce(p_progress, progress),
      budget = coalesce(p_budget, budget)
  where id = p_id
    and fence = p_fence
    and status not in ('done', 'failed', 'cancelled')
    and not cancel_requested
    and lease_owner is not null
    and lease_expires_at > now()
  returning true into v_updated;
  return coalesce(v_updated, false);
end;
$$;

create or replace function public.research_job_finish(
  p_id uuid,
  p_fence bigint,
  p_status text,
  p_result_message_id uuid,
  p_error jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated boolean;
begin
  if p_id is null or p_fence is null or p_fence < 1
     or p_status not in ('done', 'failed', 'cancelled') then
    raise exception 'argumen finish research job tidak valid' using errcode = '22023';
  end if;

  update public.research_jobs
  set status = p_status,
      result_message_id = p_result_message_id,
      error = p_error,
      completed_at = now(),
      lease_owner = null,
      lease_expires_at = null
  where id = p_id
    and fence = p_fence
    and status not in ('done', 'failed', 'cancelled')
    and lease_owner is not null
    and lease_expires_at > now()
    and (not cancel_requested or p_status = 'cancelled')
  returning true into v_updated;
  return coalesce(v_updated, false);
end;
$$;

-- CREATE OR REPLACE mempertahankan ACL; tegaskan kembali hak server-only.
revoke all on function public.research_job_create(uuid, uuid, uuid, text, jsonb, text, integer, jsonb)
  from public, anon, authenticated;
revoke all on function public.research_job_claim(text, integer, integer)
  from public, anon, authenticated;
revoke all on function public.research_job_heartbeat(uuid, bigint, integer)
  from public, anon, authenticated;
revoke all on function public.research_job_checkpoint(uuid, bigint, text, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.research_job_finish(uuid, bigint, text, uuid, jsonb)
  from public, anon, authenticated;

grant execute on function public.research_job_create(uuid, uuid, uuid, text, jsonb, text, integer, jsonb)
  to service_role;
grant execute on function public.research_job_claim(text, integer, integer) to service_role;
grant execute on function public.research_job_heartbeat(uuid, bigint, integer) to service_role;
grant execute on function public.research_job_checkpoint(uuid, bigint, text, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.research_job_finish(uuid, bigint, text, uuid, jsonb) to service_role;

comment on constraint research_jobs_status_check on public.research_jobs is
  'State durable worker Phase 294; seluruh tahap nonterminal tetap lease/fence protected.';

-- Reversal manual: terapkan kembali constraint dan lima definisi RPC dari
-- 20261009110000_research_jobs.sql setelah memastikan tidak ada baris pada
-- status noting/reconciling/quality/persisting.
