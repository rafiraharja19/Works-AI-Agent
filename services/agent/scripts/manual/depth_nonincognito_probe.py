"""Phase 280A-V (B1): probe jawaban nyata pada jalur NON-incognito, tanpa menyentuh database.

SKRIP MANUAL: memanggil Gemini NYATA (memakai kuota). Tidak dijalankan runner offline.
Supabase diganti klien palsu di memori untuk SEMUA modul yang memegang atribut `supabase`, sehingga tool ask_user tersedia
(hanya ada di non-incognito) tetapi tidak ada baris yang ditulis ke proyek mana pun.

Pemakaian (dari Backend/ai):
  AI_DEPTH_POLICY=rich .venv/Scripts/python.exe scripts/manual/depth_nonincognito_probe.py <folder-keluaran> [set]
  set: deliverable (default) | explain | all
"""
from __future__ import annotations

import io
import contextlib
import json
import os
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

AI_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(AI_DIR / "evaluation"))

import live_verify as lv  # noqa: E402
import main  # noqa: E402
from auth import get_current_user  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from telemetry_report import parse_lines  # noqa: E402

DELIVERABLE = [
    "Buatkan rencana belajar untuk saya",
    "Buatkan CV saya",
    "Buatkan itinerary liburan saya",
    "Buatkan program latihan saya",
    "Tolong buatkan proposal kegiatan",
    "Buatkan jadwal belajar UTS saya",
]
EXPLAIN = [
    "Apa itu fotosintesis?",
    "Bagaimana alur login dengan JWT?",
    "Apa bedanya SQL dan NoSQL, mana yang cocok untuk aplikasi saya?",
    "Jelaskan siklus akuntansi",
]


class FakeQuery:
    """Rantai query Supabase palsu: semua metode builder mengembalikan diri sendiri; execute() memberi data masuk akal."""

    def __init__(self, store: dict, table: str):
        self.store, self.table, self.op, self.payload = store, table, "select", None

    def __getattr__(self, name):
        def builder(*args, **kwargs):
            if name in {"insert", "upsert", "update", "delete"}:
                self.op, self.payload = name, (args[0] if args else kwargs.get("json"))
            return self
        return builder

    def execute(self):
        now = datetime.now(timezone.utc).isoformat()
        if self.op in {"insert", "upsert"}:
            rows = self.payload if isinstance(self.payload, list) else [self.payload or {}]
            out = [{"id": str(uuid.uuid4()), "created_at": now, "updated_at": now, **row} for row in rows]
            self.store.setdefault(self.table, []).extend(out)
            return SimpleNamespace(data=out, count=len(out))
        if self.op == "update":
            return SimpleNamespace(data=[{"id": str(uuid.uuid4()), **(self.payload or {})}], count=1)
        return SimpleNamespace(data=[], count=0)


class FakeSupabase:
    def __init__(self):
        self.store: dict = {}

    def table(self, name):
        return FakeQuery(self.store, name)

    from_ = table

    def rpc(self, name, params=None):
        return FakeQuery(self.store, f"rpc:{name}")

    def __getattr__(self, name):  # storage, auth, dll.: tidak dipakai di probe ini
        return mock.MagicMock()


def install_fake_supabase() -> FakeSupabase:
    fake = FakeSupabase()
    for module in list(sys.modules.values()):
        if module is not None and "supabase" in getattr(module, "__dict__", {}):
            module.__dict__["supabase"] = fake
    return fake


def call(client: TestClient, message: str) -> dict:
    buffer = io.StringIO()
    started = time.perf_counter()
    with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}), contextlib.redirect_stdout(buffer):
        response = client.post(
            "/api/chat/stream",
            data={"message": message, "incognito": "false", "history": "[]"},
            headers={"X-Response-Protocol": "2"},
        )
    frames = lv.sse_frames(response.text)
    telemetry = parse_lines(buffer.getvalue().splitlines())
    return {"http": response.status_code, "frames": frames, "telemetry": telemetry[-1] if telemetry else {},
            "seconds": round(time.perf_counter() - started, 1)}


def main_cli() -> int:
    out_dir = Path(sys.argv[1])
    which = sys.argv[2] if len(sys.argv) > 2 else "deliverable"
    questions = {"deliverable": DELIVERABLE, "explain": EXPLAIN, "all": DELIVERABLE + EXPLAIN}[which]
    out_dir.mkdir(parents=True, exist_ok=True)
    main.app.dependency_overrides[get_current_user] = lambda: lv.USER
    patches = [lv.patch_main("check_and_increment", lambda *a, **k: True),
               lv.patch_main("check_burst_guard", lambda *a, **k: True),
               lv.patch_main("_maybe_generate_title", lambda **k: None)]
    for p in patches:
        p.start()
    fake = install_fake_supabase()
    client = TestClient(main.app)
    rows = []
    for i, q in enumerate(questions, 1):
        res = call(client, q)
        ask = [f for f in res["frames"] if f.get("type") == "ask_user_question"]
        done = lv.done_frame(res)
        artifacts = [a for a in (done.get("artifacts") or []) if isinstance(a, dict)]
        row = {
            "q": q, "http": res["http"], "seconds": res["seconds"],
            "ask_user": bool(ask), "ask_questions": (ask[0].get("questions") if ask else None),
            "artifact_types": [a.get("type") for a in artifacts], "artifacts": artifacts,
            "answer": lv.final_text(res),
            "frame_types": sorted({f.get("type") for f in res["frames"]}),
        }
        rows.append(row)
        print(f"[{i}] {q} -> ask_user={row['ask_user']} artifacts={row['artifact_types']} words={len(row['answer'].split())} ({row['seconds']}s)", flush=True)
        time.sleep(2)
    (out_dir / f"nonincognito-{which}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    print("tabel palsu yang ditulis:", sorted(fake.store))
    return 0


if __name__ == "__main__":
    raise SystemExit(main_cli())
