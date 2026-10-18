"""Phase 310: probe live Mode Explain (302), Side Chat /btw (303), dan model kalkulasi rumus (304) dengan Gemini NYATA.

SKRIP MANUAL: memakai kuota Gemini (+ Tavily bila model memanggil web_search). Supabase diganti klien palsu di memori untuk SEMUA
modul, jadi tidak ada baris yang ditulis ke proyek mana pun (produksi maupun uji). Tidak dijalankan runner offline.

Pemakaian (dari Backend/ai):
  .venv/Scripts/python.exe scripts/manual/phase310_live_probe.py <folder-keluaran>
Keluaran: phase310-live.json (detail per skenario) + ringkasan PASS/FAIL di stdout.
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import re
import sys
import time
from pathlib import Path
from unittest import mock

AI_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(AI_DIR / "evaluation"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import calc_model  # noqa: E402
import explain_notes  # noqa: E402
import live_verify as lv  # noqa: E402
import main  # noqa: E402
from auth import get_current_user  # noqa: E402
from depth_nonincognito_probe import install_fake_supabase  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

EXPLAIN_QUESTION = "Jelaskan struktur dan filosofi Candi Borobudur secara lengkap."
CALC_QUESTION = (
    "Hitung energi kinetik benda bermassa 2 kg yang bergerak dengan kecepatan 3 m/s, lalu hitung juga momentumnya."
)
SIDE_QUESTION = "Kenapa disebut punden berundak?"
SIDE_REDIRECT_QUESTION = "Tolong unduh file yang kamu buat tadi"


def words(text: str) -> str:
    return " ".join(re.findall(r"[\w]+", (text or "").lower()))


def post_stream(client: TestClient, data: dict) -> dict:
    started = time.perf_counter()
    with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}), contextlib.redirect_stdout(io.StringIO()):
        response = client.post("/api/chat/stream", data=data, headers={"X-Response-Protocol": "2"})
    frames = lv.sse_frames(response.text)
    return {"http": response.status_code, "frames": frames, "seconds": round(time.perf_counter() - started, 1)}


def result(name: str, ok: bool, detail: str = "") -> dict:
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}", flush=True)
    return {"name": name, "ok": ok, "detail": detail}


def main_cli() -> int:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    main.app.dependency_overrides[get_current_user] = lambda: lv.USER
    patches = [
        lv.patch_main("check_and_increment", lambda *a, **k: True),
        lv.patch_main("check_burst_guard", lambda *a, **k: True),
        lv.patch_main("_maybe_generate_title", lambda **k: None),
    ]
    for patch in patches:
        patch.start()
    fake = install_fake_supabase()
    client = TestClient(main.app)
    checks: list[dict] = []
    detail: dict = {}

    # --- A. Mode Explain (302) -------------------------------------------------------------------------------------
    run = post_stream(client, {"message": EXPLAIN_QUESTION, "incognito": "false", "history": "[]"})
    answer = lv.final_text(run)
    notes_frames = [f for f in run["frames"] if f.get("type") == "explain_notes"]
    done = lv.done_frame(run)
    checks.append(result("A1 chat berhasil", run["http"] == 200 and bool(answer), f"{len(answer.split())} kata, {run['seconds']}s"))
    notes = notes_frames[0]["notes"] if notes_frames else []
    detail["explain"] = {"answer": answer, "notes": notes, "frame_types": sorted({f.get("type") for f in run["frames"]})}
    checks.append(result("A2 frame explain_notes terkirim setelah done", bool(notes_frames) and notes_frames[0].get("message_id") == done.get("message_id"), f"{len(notes)} catatan"))
    normalized_answer = words(answer)
    anchors_ok = all(words(n["anchor_quote"]) in normalized_answer for n in notes)
    checks.append(result("A3 anchor_quote ada di jawaban", bool(notes) and anchors_ok))
    checks.append(result("A4 bentuk catatan valid", all(explain_notes.parse_notes(json.dumps([n]), explain_notes.split_blocks(answer)) for n in notes) if notes else False))
    saved = fake.store.get("message_explain_notes", [])
    checks.append(result("A5 catatan disimpan (upsert message_explain_notes)", bool(saved) and saved[-1].get("message_id") == done.get("message_id")))

    # --- B. Model kalkulasi (304) ---------------------------------------------------------------------------------
    run_calc = post_stream(client, {"message": CALC_QUESTION, "incognito": "false", "history": "[]"})
    calc_text = lv.final_text(run_calc)
    report = calc_model.analyze(calc_text)
    detail["calc"] = {"answer": calc_text, "report": report}
    checks.append(result("B1 blok calc valid", report.get("status") == "valid", json.dumps(report)))
    checks.append(result("B2 token punya padanan (tanpa yatim)", report.get("orphan_tokens", 1) == 0 and report.get("calc_tokens", 0) >= 1))
    fence = calc_model.extract_fence(calc_text)
    if fence:
        (out_dir / "calc-model.json").write_text(fence, encoding="utf-8")

    # --- C. Side Chat (303) ---------------------------------------------------------------------------------------
    history = [
        {"id": "m1", "role": "user", "text": EXPLAIN_QUESTION},
        {"id": "m2", "role": "assistant", "text": answer},
        {"id": "m3", "role": "user", "text": "pertanyaan lanjutan di main chat (tidak boleh ikut)"},
    ]
    patches2 = [
        lv.patch_main("get_or_create_conversation", lambda **k: {"id": k.get("conversation_id"), "running_summary": None}),
        lv.patch_main("get_recent_messages", lambda **k: list(history)),
    ]
    for patch in patches2:
        patch.start()
    store_before = {table: len(rows) for table, rows in fake.store.items()}
    side = post_stream(
        client,
        {"message": SIDE_QUESTION, "side_chat_of": "conv-1", "side_anchor": "m2", "side_history": "[]"},
    )
    side_text = lv.final_text(side)
    side_types = sorted({f.get("type") for f in side["frames"]})
    detail["side"] = {"answer": side_text, "frame_types": side_types}
    checks.append(result("C1 side chat menjawab teks", side["http"] == 200 and bool(side_text.strip()), f"{len(side_text.split())} kata, {side['seconds']}s"))
    checks.append(result("C2 tanpa artifact", "artifact" not in " ".join(side_types) and "<artifact" not in side_text and "```mermaid" not in side_text))
    redirect = post_stream(
        client,
        {"message": SIDE_REDIRECT_QUESTION, "side_chat_of": "conv-1", "side_anchor": "m2", "side_history": "[]"},
    )
    redirect_frames = [f for f in redirect["frames"] if f.get("type") == "side_chat_redirect"]
    detail["side_redirect"] = {"answer": lv.final_text(redirect), "frames": redirect_frames}
    checks.append(result("C3 pertanyaan file dialihkan tanpa model", len(redirect_frames) == 1 and redirect["seconds"] < 5, f"{redirect['seconds']}s"))
    store_after = {table: len(rows) for table, rows in fake.store.items()}
    side_writes = {t: store_after.get(t, 0) - store_before.get(t, 0) for t in store_after if store_after.get(t, 0) != store_before.get(t, 0)}
    checks.append(result("C4 side chat tidak menulis tabel apa pun", not side_writes, json.dumps(side_writes)))
    # Konteks: jawaban side chat harus nyambung ke jawaban utama (mengacu Borobudur/punden/teras/undak).
    topical = bool(re.search(r"borobudur|punden|teras|undak|tingkat|gunung|meru|candi", side_text, re.IGNORECASE))
    checks.append(result("C5 jawaban memakai konteks percakapan", topical))
    for patch in reversed(patches2):
        patch.stop()

    (out_dir / "phase310-live.json").write_text(json.dumps({"checks": checks, "detail": detail}, ensure_ascii=False, indent=1), encoding="utf-8")
    failed = [c for c in checks if not c["ok"]]
    print(f"\nRINGKASAN: {len(checks) - len(failed)}/{len(checks)} PASS")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main_cli())
