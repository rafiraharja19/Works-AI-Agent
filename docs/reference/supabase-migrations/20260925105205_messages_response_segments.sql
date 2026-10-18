-- Phase 10: segmen respons berurutan (protokol v2) pada public.messages (DRAFT, belum diterapkan ke produksi).
-- ADITIF: tidak mengubah/menghapus kolom lama. Baris lama tetap versi 1 dengan segments NULL.
-- Dual-write untuk pesan v2 sampai canary Phase 12 selesai: `content` = Markdown gabungan, `artifacts` = array legacy,
-- `segments` = urutan kanonik, `response_protocol_version` = 2. Penghentian dual-write di luar scope (migrasi terpisah).
-- `segments` dibaca sebagai SATU payload per pesan dan tidak dicari dengan operator JSONB -> tanpa indeks GIN.
-- RLS/grant pada `messages` tidak berubah: kebijakan dan grant tingkat tabel yang ada otomatis berlaku untuk kolom baru.

alter table public.messages
  add column segments jsonb,
  add column response_protocol_version smallint not null default 1;

comment on column public.messages.segments is
  'Urutan kanonik ResponseSegment (protokol v2): markdown/table/diagram/chart/artifact_ref/citation_group. NULL untuk pesan v1.';
comment on column public.messages.response_protocol_version is
  'Versi protokol respons: 1 = legacy (content + artifacts), 2 = segments kanonik (dual-write).';

-- NOT VALID lalu VALIDATE agar penambahan constraint tidak memegang kunci panjang pada tabel besar.
alter table public.messages
  add constraint messages_segments_is_array
    check (segments is null or jsonb_typeof(segments) = 'array') not valid;
alter table public.messages
  add constraint messages_response_protocol_version_min
    check (response_protocol_version >= 1) not valid;

alter table public.messages validate constraint messages_segments_is_array;
alter table public.messages validate constraint messages_response_protocol_version_min;

-- Rollback (non-destruktif dulu): backend berhenti menulis v2 (header protokol) dan klien membaca lewat adapter legacy.
-- Data segmen JANGAN dihapus tanpa persetujuan eksplisit dan backup; bila benar-benar perlu:
--   alter table public.messages drop constraint messages_segments_is_array, drop constraint messages_response_protocol_version_min;
--   alter table public.messages drop column segments, drop column response_protocol_version;
