-- 14b.B4b: log langkah per run subagen (frame tool_activity yang sama dengan chat utama), untuk kartu subagen dan GET /api/subagents/runs/{id}/events.
CREATE TABLE subagent_run_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id     TEXT NOT NULL REFERENCES subagent_runs (id) ON DELETE CASCADE,
  payload    TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
CREATE INDEX subagent_run_events_run_idx ON subagent_run_events (run_id, id);
