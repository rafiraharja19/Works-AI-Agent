-- 31b.3: simpan riwayat peralihan model per pesan asisten agar UI 38.2e dapat merender chip dari riwayat tersimpan.
ALTER TABLE messages ADD COLUMN model_switches TEXT
  CHECK (model_switches IS NULL OR (json_valid(model_switches) AND json_type(model_switches) = 'array' AND length(model_switches) <= 16384));
