-- Fase 12 (D2): percakapan hasil fork mencatat asalnya supaya UI bisa memberi lencana dan tautan kembali. Judul asal disalin agar tetap terbaca
-- walau percakapan asal diganti nama atau dihapus (id tidak punya FK: asal yang dihapus hanya membuat tautan tidak aktif).
ALTER TABLE conversations ADD COLUMN forked_from_id TEXT;
ALTER TABLE conversations ADD COLUMN forked_from_title TEXT;
