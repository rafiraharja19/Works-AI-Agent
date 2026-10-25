-- 15.11-b: feed aktivitas terpadu. ``seen_at`` = kapan pemilik melihat hasil sebuah run (NULL = belum dibaca); ``background_runs`` sudah punya kolom ini sejak 0035.
-- ``notifications.dedupe_key`` membuat notifikasi tugas latar idempoten per (kunci, kanal): kunci ``source:id:status`` sama tidak menulis dua kali,
-- jadi restart backend atau pemulihan tidak menggandakan notifikasi. Baris lama tetap NULL (tidak ikut indeks unik).
ALTER TABLE agent_tasks ADD COLUMN seen_at TEXT;
ALTER TABLE job_runs ADD COLUMN seen_at TEXT;
ALTER TABLE subagent_runs ADD COLUMN seen_at TEXT;
ALTER TABLE workflow_runs ADD COLUMN seen_at TEXT;

ALTER TABLE notifications ADD COLUMN dedupe_key TEXT;
CREATE UNIQUE INDEX notifications_dedupe_idx ON notifications (dedupe_key, channel) WHERE dedupe_key IS NOT NULL;
