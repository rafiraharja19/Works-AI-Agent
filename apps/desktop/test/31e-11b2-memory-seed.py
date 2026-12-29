"""Data ingatan SEMENTARA untuk 31e-11b2-memory-interaksi.mjs. Wajib WORKS_DATA_DIR ke folder sementara."""
import os
import sys
from pathlib import Path

data_dir = os.environ.get("WORKS_DATA_DIR", "")
if not data_dir or (os.environ.get("APPDATA") and Path(data_dir).resolve().is_relative_to(Path(os.environ["APPDATA"]).resolve() / "Works")):
    raise SystemExit("menolak: WORKS_DATA_DIR harus folder sementara")
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

import agent_memory  # noqa: E402
from store import db  # noqa: E402

db.init() if hasattr(db, "init") else None


def add(text, source="extraction", **extra):
    return agent_memory.add(text, "preference", source=source, embed=False, **extra)["id"]


# Urutan daftar: terbaru dulu, jadi yang ditambah terakhir tampil teratas.
ended = add("Trial laptop is a ThinkPad.", origin="owner_said")
db.execute("UPDATE agent_memories SET expires_at = '2026-12-20T12:00:00.000000+00:00' WHERE id = ?", (ended,))
add("Prefers metric units.")
add("Works on a thermodynamics report with a 12-page limit.", origin="outside")
add("Exam week: keep answers short.", source="user", expires_at="2027-01-04")
yarn = add("I use yarn.")
npm = add("I use npm for every project.", source="user")
agent_memory.supersede(yarn, npm)
pnpm = add("I use pnpm for every new project.", origin="owner_approved")
agent_memory.supersede(npm, pnpm)
db.execute("UPDATE agent_memories SET source = 'extraction' WHERE id = ?", (pnpm,))
call = add("Call me Alex.", origin="owner_said")
agent_memory.set_pinned(call, True)
print(agent_memory.count())
