-- 3.1 (K9): folder kerja per percakapan; NULL = belum dipilih (bawaan: folder izin readwrite pertama).
ALTER TABLE conversations ADD COLUMN work_folder TEXT;
