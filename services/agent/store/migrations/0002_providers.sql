-- Fase 2: provider LLM sebagai data (menggantikan daftar model yang di-hardcode).
-- Rahasia TIDAK disimpan di sini: ``api_key_ref`` hanya nama referensi (``env:NAMA_VARIABEL``).

CREATE TABLE providers (
  id                  TEXT PRIMARY KEY,
  kind                TEXT NOT NULL CHECK (kind IN ('gemini', 'openai_compat', 'anthropic')),
  name                TEXT NOT NULL,
  base_url            TEXT,
  api_key_ref         TEXT,
  enabled             INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  daily_request_limit INTEGER CHECK (daily_request_limit IS NULL OR daily_request_limit > 0),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

-- ``model_id`` unik di seluruh provider (nama yang dipakai aplikasi); ``remote_name`` yang dikirim ke API provider.
CREATE TABLE provider_models (
  model_id        TEXT PRIMARY KEY,
  provider_id     TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  remote_name     TEXT NOT NULL,
  capabilities    TEXT NOT NULL DEFAULT '{}',   -- JSON: tools, vision, pdf, context_tokens, max_output_tokens
  input_usd_per_mtok  REAL,
  output_usd_per_mtok REAL
);

CREATE INDEX provider_models_provider_idx ON provider_models (provider_id);

-- Urutan model per peran (``agent_step``, ``vision``, ``light``, ...): posisi 0 = utama, berikutnya = fallback.
CREATE TABLE role_routes (
  role     TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position >= 0),
  model_id TEXT NOT NULL REFERENCES provider_models (model_id) ON DELETE CASCADE,
  PRIMARY KEY (role, position)
);

-- Penghitung pemakaian harian per provider (hari UTC, ``YYYY-MM-DD``).
CREATE TABLE provider_usage (
  provider_id   TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  day           TEXT NOT NULL,
  requests      INTEGER NOT NULL DEFAULT 0,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (provider_id, day)
);

-- Provider bawaan: Gemini lewat GEMINI_API_KEY. Model Gemini yang tidak terdaftar di ``provider_models`` jatuh ke sini.
INSERT INTO providers (id, kind, name, api_key_ref) VALUES ('gemini', 'gemini', 'Google Gemini', 'env:GEMINI_API_KEY');
