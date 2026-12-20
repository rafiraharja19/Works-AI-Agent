-- 31b.5: snapshot jendela rate-limit per (provider, key_ref, window) dari header/galat provider.
-- INVARIAN KEAMANAN: hanya key_ref (env:*/secret:* atau '__default__' untuk lokal); tidak pernah nilai kunci mentah.
CREATE TABLE provider_rate_limits (
  provider_id     TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  key_ref         TEXT NOT NULL CHECK (key_ref = '__default__' OR key_ref LIKE 'env:%' OR key_ref LIKE 'secret:%'),
  window_kind     TEXT NOT NULL CHECK (window_kind IN ('requests_rpm', 'tokens_tpm', 'requests_rpd', 'tokens_tpd', 'requests_window', 'tokens_window')),
  status          TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('known', 'unknown')),
  limit_value     INTEGER CHECK (limit_value IS NULL OR limit_value >= 0),
  remaining_value INTEGER CHECK (remaining_value IS NULL OR remaining_value >= 0),
  reset_at        TEXT,
  source          TEXT NOT NULL DEFAULT 'header' CHECK (source IN ('header', 'error_body', 'unknown')),
  observed_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (provider_id, key_ref, window_kind)
);

CREATE INDEX provider_rate_limits_provider_idx ON provider_rate_limits (provider_id, observed_at);
