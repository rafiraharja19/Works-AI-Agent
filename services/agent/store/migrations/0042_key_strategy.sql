-- 15.10-d: strategi pemakaian kunci per provider. round_robin = perilaku sekarang (bergiliran); priority = kunci utama dulu, yang lain hanya bila utama cooldown/nonaktif.
ALTER TABLE providers ADD COLUMN key_strategy TEXT NOT NULL DEFAULT 'round_robin' CHECK (key_strategy IN ('round_robin', 'priority'));
