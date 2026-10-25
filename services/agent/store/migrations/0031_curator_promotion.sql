-- Fase 15.4-g: curator juga menaikkan penting memori yang sering dipakai; jumlahnya dicatat per putaran (perubahannya ada di snapshot dan bisa dibatalkan).
ALTER TABLE curator_runs ADD COLUMN promoted_count INTEGER NOT NULL DEFAULT 0;
