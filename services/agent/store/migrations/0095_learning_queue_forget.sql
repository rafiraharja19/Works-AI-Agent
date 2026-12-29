-- 31e.9b: giliran yang menunggu ditinjau (app_settings `learning_queued_turns`) menyimpan salinan teks chat. Yang dihapus pemilik harus hilang juga dari sana.
-- Pemicu, bukan kode: satu titik untuk semua jalur hapus, termasuk kaskade (hapus chat, pesan jangkar side chat) dan saat emergency stop.
-- `instr` di depan: antrean hanya ditulis ulang bila memang menyebut id yang dihapus. Isi aneh tidak menggagalkan hapus (`e.type`; JSON-nya sudah dijamin CHECK tabel).
CREATE TRIGGER learning_queue_forget_conversation AFTER DELETE ON conversations BEGIN
  UPDATE app_settings SET value = (SELECT json_group_array(json(e.value)) FROM json_each(app_settings.value) e WHERE e.type = 'object' AND json_extract(app_settings.value, e.fullkey || '.c') IS NOT OLD.id)
  WHERE key = 'learning_queued_turns' AND instr(value, OLD.id) > 0;
END;
CREATE TRIGGER learning_queue_forget_message AFTER DELETE ON messages BEGIN
  UPDATE app_settings SET value = (SELECT json_group_array(json(e.value)) FROM json_each(app_settings.value) e WHERE e.type = 'object' AND json_extract(app_settings.value, e.fullkey || '.message_id') IS NOT OLD.id)
  WHERE key = 'learning_queued_turns' AND instr(value, OLD.id) > 0;
END;
CREATE TRIGGER learning_queue_forget_side_chat AFTER DELETE ON side_chats BEGIN
  UPDATE app_settings SET value = (SELECT json_group_array(json(e.value)) FROM json_each(app_settings.value) e WHERE e.type = 'object' AND json_extract(app_settings.value, e.fullkey || '.tab') IS NOT OLD.id)
  WHERE key = 'learning_queued_turns' AND instr(value, OLD.id) > 0;
END;
