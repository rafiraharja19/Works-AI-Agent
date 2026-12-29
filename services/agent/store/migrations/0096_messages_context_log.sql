-- 31e.7b: nama berkas aturan, fitur yang disiapkan atau dibuka, dan nama tool per jawaban (tanpa isi pesan).
ALTER TABLE messages ADD COLUMN context_log TEXT CHECK (context_log IS NULL OR json_valid(context_log));
