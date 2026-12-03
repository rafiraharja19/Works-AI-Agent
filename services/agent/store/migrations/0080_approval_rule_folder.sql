-- 26.2: cakupan "This folder" untuk aturan dari kartu izin; '' = berlaku di mana saja (aturan lama).
ALTER TABLE approval_rules ADD COLUMN folder TEXT NOT NULL DEFAULT '';
