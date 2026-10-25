-- Fase 15.3-c: batas kompaksi. Pesan dengan created_at <= compact_upto sudah tercakup running_summary dan tidak lagi dikirim sebagai riwayat.
ALTER TABLE conversations ADD COLUMN compact_upto TEXT;
