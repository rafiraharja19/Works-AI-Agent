-- Persistensi hasil web_search/image_search per pesan assistant -- sebelum
-- ini hanya dikirim sekali lewat SSE "done" lalu hilang begitu percakapan
-- di-reload (kolom belum ada sama sekali, insert_message() di backend
-- juga belum meneruskannya). Menyusul pola kolom `sources` yang sudah ada.
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS web_sources jsonb,
  ADD COLUMN IF NOT EXISTS images jsonb;
