-- 14b.B4a: daftar aktivitas tool satu giliran (frame `tool_activity` terakhir per panggilan), disimpan bersama pesan asisten supaya muat ulang identik.
ALTER TABLE messages ADD COLUMN tool_activity TEXT CHECK (tool_activity IS NULL OR json_valid(tool_activity));
