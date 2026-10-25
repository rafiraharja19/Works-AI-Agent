-- Fase 15.3-f: pemakaian per hari, provider, dan model (dibaca pane Usage). provider_usage tetap sebagai total per provider.
-- model_id bukan FK: model Gemini bawaan tidak terdaftar di provider_models. cost_usd = biaya daftar-harga (masukan x harga masukan + keluaran x harga keluaran)
-- yang dicatat saat panggilan terjadi; unpriced_tokens = token (masukan + keluaran) yang tercatat saat model belum punya harga.
CREATE TABLE model_usage (
  day                TEXT NOT NULL,
  provider_id        TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  model_id           TEXT NOT NULL,
  requests           INTEGER NOT NULL DEFAULT 0,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  cached_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd           REAL NOT NULL DEFAULT 0,
  unpriced_tokens    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, provider_id, model_id)
);

CREATE INDEX model_usage_day_idx ON model_usage (day);

-- Kuota panggilan pembelajaran latar per hari (PLAN 3.4: bawaan 20 panggilan peran light per hari; dipakai 15.4).
CREATE TABLE learning_usage (
  day   TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0
);
