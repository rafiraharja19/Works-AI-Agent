-- Fase 15.3-e: pool kunci API per provider.
-- extra_key_refs = daftar JSON referensi kunci tambahan (env:NAMA atau secret:nama); kunci utama tetap api_key_ref.
ALTER TABLE providers ADD COLUMN extra_key_refs TEXT NOT NULL DEFAULT '[]';

-- Kunci yang dinonaktifkan (401/402) sampai pemilik memperbaikinya. Hanya referensi dan alasan singkat; nilai kunci tidak pernah disimpan di sini.
CREATE TABLE provider_key_state (
  provider_id     TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  ref             TEXT NOT NULL,
  disabled_reason TEXT NOT NULL,
  disabled_at     TEXT NOT NULL,
  PRIMARY KEY (provider_id, ref)
);
