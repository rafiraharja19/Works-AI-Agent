-- Perbaikan Fase 4: tabel baru tidak otomatis memberi hak akses ke service_role/authenticated
-- (ditemukan lewat uji nyata Fase 5: "permission denied for table chat_files").
grant select, insert, update, delete on public.chat_files to service_role;
grant select, delete on public.chat_files to authenticated;
