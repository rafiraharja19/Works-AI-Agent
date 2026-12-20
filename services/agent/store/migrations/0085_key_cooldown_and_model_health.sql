-- 31b.1: cooldown kunci persisten pada provider_key_state + circuit breaker per model (model_health).
-- INVARIAN KEAMANAN: nilai kunci API TIDAK PERNAH disimpan di tabel ini; hanya provider_id dan ref (env:*/secret:*).

ALTER TABLE provider_key_state RENAME TO provider_key_state_old;

CREATE TABLE provider_key_state (
  provider_id     TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  ref             TEXT NOT NULL CHECK (ref LIKE 'env:%' OR ref LIKE 'secret:%'),
  disabled_reason TEXT,
  disabled_at     TEXT,
  cooldown_until  TEXT,
  cooldown_reason TEXT,
  cooldown_model  TEXT,
  last_error_code INTEGER,
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (provider_id, ref)
);

INSERT INTO provider_key_state (provider_id, ref, disabled_reason, disabled_at, updated_at)
  SELECT provider_id, ref, disabled_reason, disabled_at, COALESCE(disabled_at, strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
  FROM provider_key_state_old;

DROP TABLE provider_key_state_old;

CREATE INDEX provider_key_state_cooldown_idx ON provider_key_state (provider_id, cooldown_until);

CREATE TABLE model_health (
  model_id              TEXT PRIMARY KEY,
  state                 TEXT NOT NULL DEFAULT 'closed' CHECK (state IN ('closed', 'open', 'half_open')),
  consecutive_failures  INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  trip_count            INTEGER NOT NULL DEFAULT 0 CHECK (trip_count >= 0),
  last_error_kind       TEXT CHECK (last_error_kind IS NULL OR last_error_kind IN ('quota', 'transient', 'model_unavailable', 'auth', 'permanent')),
  last_error_code       INTEGER,
  last_failed_at        TEXT,
  open_until            TEXT,
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE INDEX model_health_open_idx ON model_health (state, open_until);
