-- 1.9.3: skill yang dipasang dengan nama lain (alias) karena nama aslinya sudah dipakai sumber lain. install_as = nama terpasang; installed_hash = hash salinan terpasang (nama di SKILL.md diganti).
ALTER TABLE catalog_items ADD COLUMN install_as TEXT;
ALTER TABLE catalog_items ADD COLUMN installed_hash TEXT;
