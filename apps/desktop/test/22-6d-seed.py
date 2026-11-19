"""Seed uji 22.6-d (folder data SEMENTARA): belanja bulan ini $24.60 (usage_calls, mesin works) di atas data seed_ui_audit.

    .venv/Scripts/python.exe -I apps/desktop/test/22-6d-seed.py <data-dir>
"""
import os
import sys
from pathlib import Path

data_dir = Path(sys.argv[1]).resolve()
if "appdata" in str(data_dir).lower() and data_dir.name.lower() == "works":
    raise SystemExit("menolak: folder data nyata")
os.environ["WORKS_DATA_DIR"] = str(data_dir)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

import provider_router  # noqa: E402
from store import db  # noqa: E402

db.reset()
assert Path(db.db_path()).resolve().parent == data_dir
today = provider_router.today()
for number in range(1, 5):
    db.execute(
        "INSERT INTO usage_calls (created_at, day, engine, origin, run_id, conversation_id, turn_no, call_no, tool, provider_id, model_id, turns, input_tokens, output_tokens, cached_tokens, cache_write_tokens, cost_usd) "
        "VALUES (?, ?, 'works', 'chat', ?, NULL, NULL, 1, NULL, 'fake', 'fake-1', 1, 1000, 100, 0, 0, 6.15)",
        (db.now_iso(), today, f"run-{number}"),
    )
print("ok")
