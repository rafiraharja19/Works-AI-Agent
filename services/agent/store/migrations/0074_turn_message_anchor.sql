-- 14b-L L5.2b: tautkan subagen, tugas latar, dan tujuan ke giliran chat yang memulainya, supaya baris inline-nya bisa dipulihkan setelah muat ulang.
-- Hanya menambah kolom nullable (tanpa FK, tanpa mengubah/menghapus data); baris lama tetap NULL dan tidak ditempel ke pesan mana pun.
-- message_id = id PESAN PENGGUNA giliran itu (id pesan bot belum ada saat subagen/tugas dimulai).
ALTER TABLE subagent_runs ADD COLUMN message_id TEXT;
ALTER TABLE background_runs ADD COLUMN message_id TEXT;
ALTER TABLE conversation_goals ADD COLUMN message_id TEXT;
