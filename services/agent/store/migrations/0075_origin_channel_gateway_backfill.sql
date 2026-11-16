-- 14b-L L9.6a: percakapan baru dari gateway (Telegram/WhatsApp/email/web-remote) tercatat `desktop` karena persiapan chat membuat
-- percakapan sebelum konteks run terisi. Isi ulang baris yang masih `desktop` seperti 0063: kanal giliran pertama di `agent_tasks`,
-- lalu peta percakapan per kanal di `app_settings`. Hanya mengubah `origin_channel` dari `desktop`; data lain tidak disentuh.
UPDATE conversations SET origin_channel = (
  SELECT t.channel FROM agent_tasks t WHERE t.conversation_id = conversations.id ORDER BY t.created_at ASC, t.id ASC LIMIT 1
)
WHERE origin_channel = 'desktop' AND (
  SELECT t.channel FROM agent_tasks t WHERE t.conversation_id = conversations.id ORDER BY t.created_at ASC, t.id ASC LIMIT 1
) IN ('web-remote', 'telegram', 'whatsapp', 'email', 'scheduler', 'webhook');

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
