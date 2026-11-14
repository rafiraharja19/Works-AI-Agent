-- 14b 11.2zc: penanda write-ahead eksekusi tool izin. Ditulis SEBELUM tool dijalankan; hasil tetap di pending_action_results.
-- Penanda ada tanpa hasil = tool mungkin sudah jalan (proses mati/simpan gagal): Retry tidak menjalankan ulang.
CREATE TABLE pending_action_starts (
  pending_id      TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  tool            TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
