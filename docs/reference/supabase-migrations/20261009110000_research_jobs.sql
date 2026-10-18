-- Phase 293 M1: pekerjaan riset tahan-restart.
--
-- Lease menggunakan fence monotonik. Setiap pemegang wajib membawa fence yang
-- dikembalikan oleh research_job_claim; mutasi dari pemegang lama tidak dapat
-- menulis checkpoint atau hasil setelah job direbut worker lain.

create table if not exists public.research_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  request_message_id uuid,
  result_message_id uuid,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 256),
  status text not null default 'queued'
    check (status in ('queued', 'planning', 'searching', 'reading', 'synthesizing', 'done', 'failed', 'cancelled')),
  query text not null check (char_length(btrim(query)) between 1 and 12000),
  options jsonb not null default '{}'::jsonb,
  checkpoint jsonb not null default '{}'::jsonb,
  progress jsonb not null default '{}'::jsonb,
  error jsonb,
  cancel_requested boolean not null default false,
  attempt integer not null default 0 check (attempt >= 0),
  fence bigint not null default 0 check (fence >= 0),
  lease_owner text check (lease_owner is null or char_length(lease_owner) between 1 and 128),
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  budget jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint research_jobs_request_message_same_conversation_fkey
    foreign key (request_message_id, conversation_id)
    references public.messages (id, conversation_id)
    on delete cascade,
  constraint research_jobs_result_message_same_conversation_fkey
    foreign key (result_message_id, conversation_id)
    references public.messages (id, conversation_id)
    on delete set null (result_message_id),
  constraint research_jobs_user_idempotency_key_key unique (user_id, idempotency_key),
  constraint research_jobs_lease_shape_check check (
    (lease_owner is null and lease_expires_at is null)
    or (lease_owner is not null and lease_expires_at is not null)
  ),
  constraint research_jobs_completed_shape_check check (
    (status in ('done', 'failed', 'cancelled') and completed_at is not null)
    or (status not in ('done', 'failed', 'cancelled'))
  )
);

create index if not exists research_jobs_user_created_idx
  on public.research_jobs (user_id, created_at desc);
create index if not exists research_jobs_status_lease_idx
  on public.research_jobs (status, lease_expires_at);

-- Phase 293 memakai kuota harian atomik Phase 284 dengan jenis terpisah agar
-- pekerjaan riset tidak menyamarkan pemakaian sebagai panggilan chat biasa.
alter table public.ai_usage
  add column if not exists research_jobs integer not null default 0;

create or replace function public.ai_usage_try_increment(p_user uuid, p_kind text, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_ok boolean;
begin
  if p_kind not in ('text_calls', 'pro_calls', 'image_calls', 'tts_calls', 'research_jobs') then
    raise exception 'jenis kuota tidak dikenal: %', p_kind using errcode = '22023';
  end if;
  if p_user is null or p_limit is null or p_limit < 1 then
    return false;
  end if;

  insert into public.ai_usage (user_id, day) values (p_user, v_day)
  on conflict (user_id, day) do nothing;

  execute format(
    'update public.ai_usage set %1$I = %1$I + 1, updated_at = now() '
    'where user_id = $1 and day = $2 and %1$I < $3 returning true',
    p_kind
  ) into v_ok using p_user, v_day, p_limit;

  return coalesce(v_ok, false);
end;
$$;

revoke all on function public.ai_usage_try_increment(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.ai_usage_try_increment(uuid, text, integer) to service_role;

drop trigger if exists research_jobs_updated_at on public.research_jobs;
create trigger research_jobs_updated_at
  before update on public.research_jobs
  for each row execute function public.update_updated_at_column();

alter table public.research_jobs enable row level security;

drop policy if exists "research jobs select own" on public.research_jobs;
create policy "research jobs select own" on public.research_jobs
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.research_jobs from anon, authenticated;
grant select on table public.research_jobs to authenticated;
grant all on table public.research_jobs to service_role;

-- Pembuatan lewat RPC menyatukan idempotensi dan batas job aktif per pengguna.
-- Baris auth.users dikunci selama transaksi agar dua create bersamaan tidak
-- sama-sama melewati hitungan active job. p_max_active berasal dari konfigurasi
-- backend, bukan input klien. request_message_id boleh NULL karena endpoint
-- membuat job sebelum pesan request harus tersedia; bila diisi, FK komposit
-- tetap mengikatnya ke conversation_id yang sama.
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

  -- Serialisasi create per pengguna, termasuk duplicate idempotency key.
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
    and status in ('queued', 'planning', 'searching', 'reading', 'synthesizing');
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
  -- p_global_concurrency adalah konfigurasi backend, bukan input klien. Default
  -- dua menjaga RPC dua-argumen tetap kompatibel. Kunci advisory BERLINGKUP
  -- TRANSAKSI ini hanya menserialkan hitungan claim, bukan lease jangka panjang.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('research_job_claim', 0));
  select count(*) into v_leased_count
  from public.research_jobs
  where status in ('queued', 'planning', 'searching', 'reading', 'synthesizing')
    and not cancel_requested
    and lease_expires_at > now();
  if v_leased_count >= p_global_concurrency then
    return;
  end if;

  select * into v_job
  from public.research_jobs
  where status in ('queued', 'planning', 'searching', 'reading', 'synthesizing')
    and not cancel_requested
    and (lease_expires_at is null or lease_expires_at <= now())
    -- Proteksi kedua bila ada legacy/direct service insert yang melewati create.
    and (
      select count(*)
      from public.research_jobs as per_user
      where per_user.user_id = research_jobs.user_id
        and per_user.status in ('queued', 'planning', 'searching', 'reading', 'synthesizing')
    ) <= 2 -- Batas per pengguna default dua; create juga menegakkannya atomik.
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
    and status in ('queued', 'planning', 'searching', 'reading', 'synthesizing')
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
     or p_status not in ('planning', 'searching', 'reading', 'synthesizing') then
    raise exception 'argumen checkpoint research job tidak valid' using errcode = '22023';
  end if;

  update public.research_jobs
  set status = p_status,
      checkpoint = coalesce(p_checkpoint, checkpoint),
      progress = coalesce(p_progress, progress),
      budget = coalesce(p_budget, budget)
  where id = p_id
    and fence = p_fence
    and status in ('queued', 'planning', 'searching', 'reading', 'synthesizing')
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
    and status in ('queued', 'planning', 'searching', 'reading', 'synthesizing')
    and lease_owner is not null
    and lease_expires_at > now()
    and (not cancel_requested or p_status = 'cancelled')
  returning true into v_updated;
  return coalesce(v_updated, false);
end;
$$;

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

comment on table public.research_jobs is
  'Job Deep Research ber-checkpoint; lease dan fence wajib cocok untuk mutasi worker.';
comment on column public.research_jobs.fence is
  'Token fencing monotonik; pemegang lease lama tidak boleh melanjutkan mutasi setelah klaim baru.';

/*
Reversal (hanya dokumentasi, tidak dijalankan):
drop function if exists public.research_job_finish(uuid, bigint, text, uuid, jsonb);
drop function if exists public.research_job_checkpoint(uuid, bigint, text, jsonb, jsonb, jsonb);
drop function if exists public.research_job_heartbeat(uuid, bigint, integer);
drop function if exists public.research_job_claim(text, integer, integer);
drop function if exists public.research_job_create(uuid, uuid, uuid, text, jsonb, text, integer, jsonb);
drop table if exists public.research_jobs;
*/
