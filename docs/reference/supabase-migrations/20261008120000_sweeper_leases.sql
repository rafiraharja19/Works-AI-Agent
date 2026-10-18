-- Phase 273: satu penyapu per interval untuk seluruh worker/instance backend.
-- Pilihan desain: tabel lease, BUKAN pg_try_advisory_lock. PostgREST memakai pool koneksi, sehingga advisory lock level-sesi
-- dapat tertinggal di koneksi yang dikembalikan ke pool (atau dilepas dari koneksi lain), dan advisory lock level-transaksi
-- lepas saat RPC selesai. Lease berbatas waktu aman terhadap keduanya dan pulih sendiri bila pemegangnya mati.

create table if not exists public.sweeper_leases (
  name text primary key check (char_length(name) between 1 and 64),
  holder text not null check (char_length(holder) between 1 and 128),
  expires_at timestamptz not null
);

alter table public.sweeper_leases enable row level security;
revoke all on table public.sweeper_leases from anon, authenticated;
grant select, insert, update, delete on table public.sweeper_leases to service_role;

create or replace function public.try_acquire_sweeper_lease(p_name text, p_holder text, p_ttl_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acquired boolean;
begin
  if p_name is null or char_length(p_name) not between 1 and 64
     or p_holder is null or char_length(p_holder) not between 1 and 128
     or p_ttl_seconds is null or p_ttl_seconds not between 1 and 86400 then
    raise exception 'argumen lease tidak valid' using errcode = '22023';
  end if;

  -- Berhasil bila lease belum ada, sudah kedaluwarsa, atau pemegangnya sama (perpanjangan).
  insert into public.sweeper_leases as l (name, holder, expires_at)
  values (p_name, p_holder, now() + make_interval(secs => p_ttl_seconds))
  on conflict (name) do update
    set holder = excluded.holder, expires_at = excluded.expires_at
    where l.expires_at <= now() or l.holder = excluded.holder
  returning true into v_acquired;

  return coalesce(v_acquired, false);
end;
$$;

revoke all on function public.try_acquire_sweeper_lease(text, text, integer) from public, anon, authenticated;
grant execute on function public.try_acquire_sweeper_lease(text, text, integer) to service_role;

/*
Reversal (hanya dokumentasi, tidak dijalankan):
drop function if exists public.try_acquire_sweeper_lease(text, text, integer);
drop table if exists public.sweeper_leases;
*/
