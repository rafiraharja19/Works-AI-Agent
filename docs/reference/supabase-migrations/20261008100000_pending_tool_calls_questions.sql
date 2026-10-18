-- Phase 271 (langkah A, aditif): kolom `questions` agar klien tidak perlu membaca `state`.
-- `state` berisi system prompt, riwayat konten model, dan thought signature; frontend hanya butuh daftar pertanyaan
-- untuk memulihkan kartu pertanyaan setelah muat ulang. Backend mengisi kolom ini saat menyimpan jeda.
-- Langkah B (migrasi 20261008110000) mencabut SELECT klien pada `state` SETELAH backend dan frontend baru live.

alter table public.pending_tool_calls add column if not exists questions jsonb;

-- Isi ulang baris jeda yang sudah ada dari argumen function_call ask_user_question terakhir di state.contents.
create or replace function public.pending_tool_calls_extract_questions_tmp(p_state jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_content jsonb;
  v_part jsonb;
  i integer;
  j integer;
begin
  if jsonb_typeof(p_state -> 'contents') is distinct from 'array' then
    return null;
  end if;
  for i in reverse jsonb_array_length(p_state -> 'contents') - 1 .. 0 loop
    v_content := (p_state -> 'contents') -> i;
    if jsonb_typeof(v_content -> 'parts') = 'array' then
      for j in reverse jsonb_array_length(v_content -> 'parts') - 1 .. 0 loop
        v_part := (v_content -> 'parts') -> j;
        if (v_part -> 'function_call' -> 'args') ? 'questions' then
          return v_part -> 'function_call' -> 'args' -> 'questions';
        end if;
      end loop;
    end if;
  end loop;
  return null;
end;
$$;

update public.pending_tool_calls
set questions = public.pending_tool_calls_extract_questions_tmp(state)
where questions is null;

drop function public.pending_tool_calls_extract_questions_tmp(jsonb);

/*
Reversal (hanya dokumentasi, tidak dijalankan):
alter table public.pending_tool_calls drop column if exists questions;
*/
