-- 21.1 (AB-02-01): hasil tindakan yang disetujui lewat kartu, disimpan per checkpoint sebelum model dipanggil lagi.
-- Bila lanjutan gagal (model/jaringan) dan pengguna mengirim ulang jawabannya, tindakan TIDAK dijalankan dua kali: hasil tersimpan dipakai ulang.
CREATE TABLE pending_action_results (
  pending_id      TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  tool            TEXT NOT NULL,
  result          TEXT NOT NULL CHECK (json_valid(result)),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
