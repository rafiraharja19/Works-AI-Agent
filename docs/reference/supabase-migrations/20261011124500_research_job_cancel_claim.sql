-- R06: job yang dibatalkan sebelum worker pertama harus tetap dapat diklaim.
-- Worker pemegang fence akan menutupnya `cancelled` tanpa menjalankan tahap.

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
    and lease_expires_at > now();
  if v_leased_count >= p_global_concurrency then
    return;
  end if;

  select * into v_job
  from public.research_jobs
  where status not in ('done', 'failed', 'cancelled')
    and (lease_expires_at is null or lease_expires_at <= now())
    and (
      select count(*)
      from public.research_jobs as per_user
      where per_user.user_id = research_jobs.user_id
        and per_user.status not in ('done', 'failed', 'cancelled')
    ) <= 2
  -- Batalkan secepatnya sebelum job biasa agar slot tidak tertahan.
  order by cancel_requested desc, created_at, id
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

revoke all on function public.research_job_claim(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.research_job_claim(text, integer, integer) to service_role;

comment on function public.research_job_claim(text, integer, integer) is
  'Claim fenced untuk job aktif, termasuk cancel_requested agar worker dapat menutupnya cancelled.';

-- Reversal manual: terapkan kembali definisi research_job_claim dari
-- 20261011123000 setelah memastikan tidak ada job cancel_requested tertunda.
