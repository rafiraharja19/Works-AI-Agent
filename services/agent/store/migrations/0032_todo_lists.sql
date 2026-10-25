-- Fase 15.5-a: daftar tugas (tool `todo`) per percakapan. Satu daftar per percakapan, diganti utuh tiap pembaruan; ikut terhapus bersama percakapannya.
CREATE TABLE todo_lists (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  items           TEXT NOT NULL DEFAULT '[]',
  updated_at      TEXT NOT NULL
);
