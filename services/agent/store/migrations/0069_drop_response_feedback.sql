-- 14b.10a-4: like/dislike dihapus dari produk (keputusan pemilik); tabel umpan balik jawaban dan trigger-nya tidak dipakai lagi.
DROP TRIGGER IF EXISTS ai_response_feedback_updated_at;
DROP TABLE IF EXISTS ai_response_feedback;
