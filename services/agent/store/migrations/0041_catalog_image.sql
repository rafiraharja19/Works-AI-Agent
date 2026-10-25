-- 15.9-d (Docker): citra sandbox per item katalog. Nilainya divalidasi terhadap `executor.ALLOWED_IMAGES` di kode; NULL = bawaan menurut runtime.
ALTER TABLE catalog_items ADD COLUMN image TEXT;
