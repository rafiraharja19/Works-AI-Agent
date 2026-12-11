-- 32.1: izin menyetujui per perangkat. Perangkat lama tetap boleh (1); perangkat baru mengikuti pengaturan new_devices_can_approve.
-- Rollback: kolom tambahan tidak mengganggu kode lama (SELECT/INSERT tanpa kolom ini tetap jalan); tidak perlu DROP.
ALTER TABLE remote_devices ADD COLUMN can_approve INTEGER NOT NULL DEFAULT 1 CHECK (can_approve IN (0, 1));
