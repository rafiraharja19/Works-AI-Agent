-- Phase 284 M2 (audit Codex AUD-006): kuota harian atomik.
-- Sebelumnya backend membaca ai_usage lalu upsert nilai+1 (read -> write), sehingga request bersamaan bisa kehilangan increment
-- dan melewati batas. Fungsi ini menaikkan satu kolom secara atomik HANYA bila masih di bawah batas, dalam satu statement UPDATE
-- (baris dikunci; WHERE dievaluasi ulang setelah kunci pada READ COMMITTED).
-- Hanya service_role yang boleh mengeksekusi; kolom divalidasi terhadap daftar tetap (tidak ada identifier dari input bebas).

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
  if p_kind not in ('text_calls', 'pro_calls', 'image_calls', 'tts_calls') then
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

/*
Reversal (hanya dokumentasi, tidak dijalankan):
drop function if exists public.ai_usage_try_increment(uuid, text, integer);
*/
