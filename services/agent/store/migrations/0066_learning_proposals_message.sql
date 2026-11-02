-- 14b.B4f: tautan usulan/hasil belajar ke pesan asisten yang memicunya, supaya chat dapat menampilkan "Remembered: ... · Undo" di bawah jawaban.
ALTER TABLE learning_proposals ADD COLUMN message_id TEXT;
CREATE INDEX learning_proposals_message_idx ON learning_proposals (message_id) WHERE message_id IS NOT NULL;
