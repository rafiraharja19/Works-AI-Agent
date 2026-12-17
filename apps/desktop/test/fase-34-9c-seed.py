"""Seed uji Fase 34.9c: satu percakapan dengan kartu izin "Open <situs>" tertunda, bentuk sama dengan kartu nyata. Hanya folder data sementara.

    python -I fase-34-9c-seed.py <folder data sementara>   (cetak id percakapan)
"""
import sys
from pathlib import Path

repo = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(repo / "services" / "agent" / "scripts" / "manual"))
import seed_ui_audit as seed  # noqa: E402

data_dir = Path(sys.argv[1])
seed.refuse_real_data_dir(data_dir)
data_dir.mkdir(parents=True, exist_ok=True)
import os  # noqa: E402

os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(repo / "services" / "agent"))
from pending_tool_calls import save_pending_tool_call  # noqa: E402
from store import db  # noqa: E402

db.reset()
assert Path(db.db_path()).resolve().parent == data_dir.resolve()
questions = seed._approval(
    "Open example.org in the Works agent tab", "browser_navigate", "example.org",
    {"type": "command", "text": "browser_navigate https://example.org/"}, "Works agent tab (separate sign-ins)",
)
conv = db.insert("conversations", {"title": "Agent tab · Open example.org"})
user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Open example.org and fill the form"})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
save_pending_tool_call(conv["id"], "ask_user_question", seed._pending_state(user["id"], "Open example.org and fill the form", questions), questions=questions)
print(conv["id"])
