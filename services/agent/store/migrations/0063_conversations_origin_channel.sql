-- 14b.B1a (G1, Q4): kanal asal percakapan. Berbeda dari `messages.origin` (0061, provenance tepercaya/tidak): ini kanal yang membuka percakapan,
-- dipakai UI untuk mengelompokkan riwayat (Desktop, WhatsApp, Telegram, Email, ...). Nilai mengikuti `channels.KNOWN_CHANNELS`.
ALTER TABLE conversations ADD COLUMN origin_channel TEXT NOT NULL DEFAULT 'desktop'
  CHECK (origin_channel IN ('desktop', 'web-remote', 'telegram', 'whatsapp', 'email', 'scheduler', 'webhook'));

-- Isi ulang 1: kanal giliran pertama percakapan (`agent_tasks`; log tugas bisa sudah dibuang retensi, maka ada isi ulang 2).
UPDATE conversations SET origin_channel = (
  SELECT t.channel FROM agent_tasks t WHERE t.conversation_id = conversations.id ORDER BY t.created_at ASC, t.id ASC LIMIT 1
)
WHERE (
  SELECT t.channel FROM agent_tasks t WHERE t.conversation_id = conversations.id ORDER BY t.created_at ASC, t.id ASC LIMIT 1
) IN ('web-remote', 'telegram', 'whatsapp', 'email', 'scheduler', 'webhook');

-- Isi ulang 2: peta percakapan per kanal di `app_settings` (JSON objek {kunci: id percakapan}); hanya untuk yang masih `desktop`.
-- CASE menjaga json_each dari nilai yang bukan objek JSON sah.
UPDATE conversations SET origin_channel = 'telegram' WHERE origin_channel = 'desktop' AND id IN (
  SELECT j.value FROM app_settings s, json_each(CASE WHEN json_valid(s.value) THEN CASE WHEN json_type(s.value) = 'object' THEN s.value ELSE '{}' END ELSE '{}' END) j
  WHERE s.key = 'telegram_conversations'
);
UPDATE conversations SET origin_channel = 'email' WHERE origin_channel = 'desktop' AND id IN (
  SELECT j.value FROM app_settings s, json_each(CASE WHEN json_valid(s.value) THEN CASE WHEN json_type(s.value) = 'object' THEN s.value ELSE '{}' END ELSE '{}' END) j
  WHERE s.key = 'email_conversations'
);
UPDATE conversations SET origin_channel = 'whatsapp' WHERE origin_channel = 'desktop' AND id IN (
  SELECT j.value FROM app_settings s, json_each(CASE WHEN json_valid(s.value) THEN CASE WHEN json_type(s.value) = 'object' THEN s.value ELSE '{}' END ELSE '{}' END) j
  WHERE s.key = 'whatsapp_conversations'
);

CREATE INDEX conversations_origin_channel_idx ON conversations (origin_channel, updated_at);
