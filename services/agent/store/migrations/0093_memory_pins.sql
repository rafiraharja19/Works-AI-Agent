-- Fase 31e.9c: semat memori. Semat hanya menunjuk (id memori global, atau hash satu baris MEMORY Bot / catatan Team); dokumen tidak diubah.
-- Baris yang disunting mendapat hash baru, jadi sematnya lepas. Pemicu membuang semat saat ingatan, Bot, atau Team dihapus.
CREATE TABLE memory_pins (
  scope_kind TEXT NOT NULL CHECK (scope_kind IN ('global', 'bot', 'team')),
  scope_id   TEXT NOT NULL DEFAULT '',
  item_key   TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (scope_kind, scope_id, item_key)
);

CREATE TRIGGER memory_pins_memory_deleted AFTER DELETE ON agent_memories BEGIN
  DELETE FROM memory_pins WHERE scope_kind = 'global' AND item_key = OLD.id;
END;

CREATE TRIGGER memory_pins_bot_deleted AFTER DELETE ON bots BEGIN
  DELETE FROM memory_pins WHERE scope_kind = 'bot' AND scope_id = OLD.id;
END;

CREATE TRIGGER memory_pins_team_deleted AFTER DELETE ON bot_teams BEGIN
  DELETE FROM memory_pins WHERE scope_kind = 'team' AND scope_id = OLD.id;
END;
