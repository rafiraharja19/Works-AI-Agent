-- 22.3-d / 25.7: level gaya jawaban yang berlaku pada tiap panggilan provider. Satu baris per usage_calls (1:1, ikut terhapus oleh retensi).
-- Baris lama di-backfill ('standard','off') dan level_known=0; statistik hanya menghitung level_known=1.
CREATE TABLE usage_call_style (
  usage_call_id     INTEGER PRIMARY KEY REFERENCES usage_calls(id) ON DELETE CASCADE,
  response_length   TEXT    NOT NULL DEFAULT 'standard' CHECK (response_length IN ('terse','brief','standard','detailed')),
  coding_rules      TEXT    NOT NULL DEFAULT 'off'      CHECK (coding_rules IN ('off','lite','full','ultra')),
  high_risk_skipped INTEGER NOT NULL DEFAULT 0 CHECK (high_risk_skipped IN (0,1)),
  rules_applied     INTEGER NOT NULL DEFAULT 0 CHECK (rules_applied IN (0,1)),
  level_known       INTEGER NOT NULL DEFAULT 1 CHECK (level_known IN (0,1))
);
INSERT INTO usage_call_style (usage_call_id, level_known)
SELECT id, 0 FROM usage_calls;
