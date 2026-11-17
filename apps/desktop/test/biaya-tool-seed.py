"""Seed uji 14c-3 (folder data SEMENTARA): satu percakapan dengan 7 panggilan provider di giliran 1, plus agregat `model_usage` dan `usage_calls` hari ini.

    .venv/Scripts/python.exe -I apps/desktop/test/biaya-tool-seed.py <data-dir>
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
provider_router.upsert_provider("fake", "openai_compat", "Fake", "http://127.0.0.1:9/v1", None, True, None)
provider_router.upsert_model("fake-1", "fake", capabilities={"tools": True})
db.execute("UPDATE provider_models SET input_usd_per_mtok = 3.0, output_usd_per_mtok = 15.0 WHERE model_id = 'fake-1'")

conv = db.insert("conversations", {"title": "Biaya per tool"})
user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "cari lalu rangkum"})
asst = db.insert("messages", {
    "conversation_id": conv["id"], "role": "assistant", "content": "Ringkasan selesai.", "parent_id": user["id"],
    "model": "fake-1", "input_tokens": 7000, "output_tokens": 700, "cost_usd": 0.0315,
})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))

tools = ["web_search", "web_search", "read_file", "run_shell,read_file", "edit", "memory_save", None]
today = provider_router.today()
for number, tool in enumerate(tools, 1):
    inp, out = 1000, 100
    cost = round((inp * 3.0 + out * 15.0) / 1e6, 6)
    db.execute(
        "INSERT INTO usage_calls (created_at, day, engine, origin, run_id, conversation_id, turn_no, call_no, tool, provider_id, model_id, turns, input_tokens, output_tokens, cached_tokens, cache_write_tokens, cost_usd) "
        "VALUES (?, ?, 'works', 'chat', 'run-1', ?, 1, ?, ?, 'fake', 'fake-1', 1, ?, ?, 0, 0, ?)",
        (db.now_iso(), today, conv["id"], number, tool, inp, out, cost),
    )
db.execute(
    "INSERT INTO model_usage (day, provider_id, model_id, requests, input_tokens, output_tokens, cost_usd) VALUES (?, 'fake', 'fake-1', 7, 7000, 700, 0.0315)",
    (today,),
)
print(conv["id"])
