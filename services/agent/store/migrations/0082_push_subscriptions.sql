-- 32.2: langganan Web Push, satu per perangkat berpasangan (ADR docs/ARCHITECTURE.md 11.2). endpoint, p256dh, dan auth adalah rahasia: tidak pernah masuk log atau respons.
-- Rollback: tabel baru yang tidak dibaca kode lama; `DROP TABLE push_subscriptions` mengembalikan skema 0081 tanpa kehilangan data lain.
CREATE TABLE push_subscriptions (
  id              TEXT PRIMARY KEY,
  device_id       TEXT NOT NULL UNIQUE REFERENCES remote_devices(id) ON DELETE CASCADE,
  endpoint        TEXT NOT NULL UNIQUE,
  p256dh          TEXT NOT NULL,
  auth            TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  last_success_at TEXT
);
