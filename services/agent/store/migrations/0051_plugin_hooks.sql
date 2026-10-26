-- 15.8-f: hook yang berasal dari plugin (hooks/hooks.json) ditandai pemiliknya supaya ikut terhapus bersama plugin.
ALTER TABLE tool_hooks ADD COLUMN plugin TEXT;
