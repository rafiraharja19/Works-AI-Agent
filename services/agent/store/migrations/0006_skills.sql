-- Fase 7: indeks skill (format agentskills.io). FOLDER di ``<data>/skills/<name>/`` adalah sumber kebenaran; tabel ini hanya indeks
-- (versi, hash isi, asal, penghitung) dan antrean persetujuan. Skill baru/pembaruan wajib disetujui pengguna sebelum aktif.

CREATE TABLE agent_skills (
  name            TEXT PRIMARY KEY,
  description     TEXT NOT NULL,
  revision        INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  content_hash    TEXT NOT NULL,
  source          TEXT NOT NULL CHECK (source IN ('folder', 'zip', 'git', 'proposed', 'manual')),
  origin          TEXT,
  license         TEXT,
  requested_tools TEXT NOT NULL DEFAULT '[]',   -- JSON: permintaan ``allowed-tools`` (BUKAN izin)
  enabled         INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  tampered        INTEGER NOT NULL DEFAULT 0 CHECK (tampered IN (0, 1)),
  use_count       INTEGER NOT NULL DEFAULT 0,
  success_count   INTEGER NOT NULL DEFAULT 0,
  fail_count      INTEGER NOT NULL DEFAULT 0,
  approved_at     TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

-- Usulan menunggu persetujuan (isi ada di ``<data>/skills/.staging/<name>/``, belum terbaca ``use_skill``).
CREATE TABLE agent_skill_proposals (
  name            TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('new', 'update')),
  description     TEXT NOT NULL,
  staged_hash     TEXT NOT NULL,
  source          TEXT NOT NULL CHECK (source IN ('folder', 'zip', 'git', 'proposed', 'manual')),
  origin          TEXT,
  requested_tools TEXT NOT NULL DEFAULT '[]',
  warnings        TEXT NOT NULL DEFAULT '[]',
  diff            TEXT,
  proposed_by     TEXT NOT NULL DEFAULT 'user' CHECK (proposed_by IN ('user', 'agent')),
  task_id         TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

-- Versi lama (salinan folder di ``<data>/skills/.versions/<name>/<revision>/``) untuk rollback.
CREATE TABLE agent_skill_versions (
  name         TEXT NOT NULL,
  revision     INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (name, revision)
);
