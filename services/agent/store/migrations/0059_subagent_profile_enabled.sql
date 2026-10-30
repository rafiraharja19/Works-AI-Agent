-- 20.3: sakelar aktif per profil subagen. Profil mati tidak ditawarkan ke model (deskripsi delegate) dan tidak bisa dipanggil walau disebut namanya.
-- Baris yang sudah ada tetap aktif (DEFAULT 1).
ALTER TABLE subagent_profiles ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1));
