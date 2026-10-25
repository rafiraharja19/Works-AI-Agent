-- 15.10-b: mode bayangan kompresi hasil tool. Hanya MENGHITUNG berapa yang akan dihemat; teks yang dilihat model tidak pernah berubah.
-- saved_tokens = estimasi token hemat per hari/provider/model (chars / 4); tool_compression_stats = penyebut dan hemat per hari dan jenis tool
-- (observed_chars = semua hasil tool yang diamati, saved_chars = yang akan terhemat, capped_chars = sebagian dari itu yang berasal dari MEMOTONG daftar panjang, yaitu membuang baris; sisanya tanpa kehilangan) agar persen terhadap token hasil tool bisa dihitung.
ALTER TABLE model_usage ADD COLUMN saved_tokens INTEGER NOT NULL DEFAULT 0;

CREATE TABLE tool_compression_stats (
  day            TEXT NOT NULL,
  tool           TEXT NOT NULL,
  calls          INTEGER NOT NULL DEFAULT 0,
  observed_chars INTEGER NOT NULL DEFAULT 0,
  saved_chars    INTEGER NOT NULL DEFAULT 0,
  capped_chars   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, tool)
);

CREATE INDEX tool_compression_stats_day_idx ON tool_compression_stats (day);
