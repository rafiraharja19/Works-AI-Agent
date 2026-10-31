-- 21.1 (AB-07-01): asal pesan. `owner` = diketik pemilik (aplikasi, Telegram/WhatsApp terpasang); `channel_untrusted` = isi dari webhook, email, atau
-- jadwal; `tool` = dicadangkan. Pesan lama dianggap `owner` (keputusan pemilik 2026-10-31). Jalur belajar otomatis hanya membaca `owner`.
ALTER TABLE messages ADD COLUMN origin TEXT NOT NULL DEFAULT 'owner' CHECK (origin IN ('owner', 'channel_untrusted', 'tool'));
