-- 15.8-d katalog sumber skill: repo git https yang dipercaya pemilik untuk dipindai ke antrean katalog (tanpa mengaktifkan apa pun).
CREATE TABLE skill_sources (
  id              TEXT PRIMARY KEY,
  url             TEXT NOT NULL,
  subdir          TEXT NOT NULL DEFAULT '',
  label           TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  last_scanned_at TEXT,
  last_commit     TEXT,
  last_queued     INTEGER,
  last_skipped    INTEGER,
  last_error      TEXT,
  UNIQUE (url, subdir)
);
