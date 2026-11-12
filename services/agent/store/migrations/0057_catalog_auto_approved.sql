-- 1.9.0: item katalog yang disetujui otomatis oleh kebijakan (bukan oleh pemilik) ditandai supaya bisa dicabut sekaligus, plus ringkasan hasil verifikasi mesin.
ALTER TABLE catalog_items ADD COLUMN auto_approved INTEGER NOT NULL DEFAULT 0;
ALTER TABLE catalog_items ADD COLUMN verification TEXT;
