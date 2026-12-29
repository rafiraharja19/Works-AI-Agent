"""Seed SEMENTARA untuk 31e-11b4-learned-interaksi.mjs: model palsu, tiga chat dengan satu giliran yang menunggu belajar per sesi.

    python -I test/31e-11b4-learned-seed.py <data-dir> <base-url>
    python -I test/31e-11b4-learned-seed.py <data-dir> --late   (antrekan chat proyek setelah chat itu terbuka)
"""
import os
import sys
from pathlib import Path

data_dir, base_url = Path(sys.argv[1]).resolve(), sys.argv[2]
if os.environ.get("APPDATA") and data_dir.is_relative_to(Path(os.environ["APPDATA"]).resolve() / "Works"):
    raise SystemExit("menolak: folder data nyata")
os.environ["WORKS_DATA_DIR"] = str(data_dir)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

import agent_memory  # noqa: E402
import learning_turn  # noqa: E402
import provider_router  # noqa: E402
from store import db  # noqa: E402

LAST = ("Actually, I now use pnpm, not npm, for every new project.", "Noted. I will set this one up with pnpm and keep the lockfile in the root.")


def enqueue(cid, turn, message_id):
    learning_turn.enqueue(*turn, [], [{"role": "user", "text": "hi"}, {"role": "model", "text": "hi"}], cid, message_id=message_id)


if base_url == "--late":  # menyusul saat aplikasi sudah jalan: barisnya pasti datang setelah chat terbuka
    row = db.row("SELECT id, active_leaf_id FROM conversations WHERE title = ?", ("Set up the new project",))
    enqueue(row["id"], LAST, row["active_leaf_id"])
    raise SystemExit(0)

db.reset()
assert Path(db.db_path()).resolve().parent == data_dir
provider_router.upsert_provider("fake", "openai_compat", "Fake", base_url, None, True, None)
provider_router.upsert_model("fake-1", "fake", capabilities={"tools": True})
for role in ("agent_step", "light", "chat", "default", "fast", "smart"):
    provider_router.set_role_route(role, ["fake-1"])


def chat(title, turns, queue=True):
    cid = db.insert("conversations", {"title": title})["id"]
    parent = None
    for index, (message, answer) in enumerate(turns):
        for role, content in (("user", message), ("assistant", answer)):
            parent = db.insert("messages", {"conversation_id": cid, "role": role, "content": content, "parent_id": parent, "created_at": f"2026-12-28T10:{index:02d}:{0 if role == 'user' else 30:02d}.000000+00:00"})["id"]
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, cid))
    if queue:
        enqueue(cid, turns[-1], parent)


filler = [(f"Explain step {n} of the setup.", "Here is the step.\n\n" + "A line of explanation that fills the page.\n\n" * 4) for n in range(1, 5)]
agent_memory.add("I use npm for every project.", "preference", source="extraction", embed=False)
chat("Plan the exam week", [("Actually, keep my exam week answers short, use metric units and cite sources.", "Noted.")])
chat("Lab report units", [("Actually, I prefer metric units in all lab reports.", "Done. All values are in metric units.")])
chat("Set up the new project", [*filler, LAST], queue=False)
assert len(learning_turn.queued()) == 2, learning_turn.queued()
print("seed ok")
