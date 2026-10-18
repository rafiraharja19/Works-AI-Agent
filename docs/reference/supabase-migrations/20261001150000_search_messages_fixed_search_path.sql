-- Advisor Supabase (SECURITY, WARN): function_search_path_mutable pada public.search_messages(text, integer).
--
-- Fungsi ini SECURITY INVOKER (berjalan dengan hak pemanggil, RLS tetap berlaku), bahasa SQL, STABLE. Semua objek yang
-- dipakainya sudah dikualifikasi skema (public.messages, public.conversations, auth.uid()) atau berada di pg_catalog
-- (plainto_tsquery, ts_rank), yang selalu dicari lebih dulu. Mengunci search_path ke `public, pg_temp` karenanya tidak
-- mengubah hasil, hanya menutup kemungkinan objek dengan nama sama di skema lain membayangi objek yang dimaksud.
--
-- Reversible: ALTER FUNCTION public.search_messages(text, integer) RESET search_path;
-- Status: BELUM diterapkan ke produksi pada saat file ini dibuat (2026-10-01).
ALTER FUNCTION public.search_messages(text, integer) SET search_path = public, pg_temp;
