-- 14b.B4c: ringkasan pikiran model (thought) satu giliran asisten dari provider yang mendukung; NULL = tidak ada. UI menampilkannya sebagai "Thought for Ns" terlipat.
ALTER TABLE messages ADD COLUMN reasoning TEXT;
