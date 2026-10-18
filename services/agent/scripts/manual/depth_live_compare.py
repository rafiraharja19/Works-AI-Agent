"""Phase 280A M5 — pembanding live kapabilitas: pertanyaan sehari-hari (tanpa meminta visual) lewat pipeline produksi nyata.

SKRIP MANUAL: memanggil Gemini NYATA (memakai kuota). Tidak dijalankan runner offline.
Pemakaian (dari Backend/ai): AI_DEPTH_POLICY=rich .venv/Scripts/python.exe scripts/manual/depth_live_compare.py <folder-keluaran>
Bandingkan dengan AI_DEPTH_POLICY=legacy. Jalankan dari tasku-buddy-backend/Backend/ai dengan .venv python. Auth/DB dipalsukan (pola evaluation/live_verify.py),
Gemini NYATA. Keluaran: JSON + ringkasan markdown di folder argumen pertama.
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

AI_DIR = Path.cwd()
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(AI_DIR / "evaluation"))

import live_verify as lv  # noqa: E402
import main  # noqa: E402
from auth import get_current_user  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from test_support_patching import patch_main  # noqa: E402

QUESTIONS = [
    "Apa itu fotosintesis?",
    "Bagaimana cara kerja internet?",
    "Jelaskan perbedaan TCP dan UDP",
    "Bagaimana proses pembuatan undang-undang di Indonesia?",
    "Apa itu rekursi dalam pemrograman?",
    "Cara membuat rumus VLOOKUP di Excel",
    "Jelaskan siklus akuntansi",
    "Bagaimana cara kerja vaksin?",
    "Apa bedanya SQL dan NoSQL, mana yang cocok untuk aplikasi saya?",
    "Jelaskan hukum Newton",
    "Bagaimana cara belajar efektif untuk UTS minggu depan?",
    "Apa itu supply dan demand?",
    "Bagaimana alur login dengan JWT?",
    "Jelaskan struktur sel hewan",
    "Buatkan rencana belajar Python untuk pemula",
    "Apa itu inflasi dan dampaknya?",
]

FENCE_RE = re.compile(r"^(`{3,}|~{3,})[ \t]*([^\r\n]*)\r?\n(.*?)^\1[ \t]*$", re.MULTILINE | re.DOTALL)
TABLE_RE = re.compile(r"^\s*\|.+\|\s*\n\s*\|[\s:|-]+\|\s*$", re.MULTILINE)


def measure(text: str) -> dict:
    fences = FENCE_RE.findall(text)
    langs = [f[1].strip().split()[0].lower() if f[1].strip() else "" for f in fences]
    prose = FENCE_RE.sub(" ", text)
    return {
        "words": len(re.findall(r"\w+", prose)),
        "h2": len(re.findall(r"^##\s", text, re.MULTILINE)),
        "h3": len(re.findall(r"^###\s", text, re.MULTILINE)),
        "ascii_blocks": sum(1 for lang in langs if lang in {"", "text", "txt", "ascii", "plaintext"}),
        "code_blocks": sum(1 for lang in langs if lang not in {"", "text", "txt", "ascii", "plaintext", "mermaid"}),
        "code_langs": [lang for lang in langs if lang not in {"", "text", "txt", "ascii", "plaintext"}],
        "md_tables": len(TABLE_RE.findall(text)),
        "bullets": len(re.findall(r"^\s*[-*]\s", text, re.MULTILINE)),
        "numbered": len(re.findall(r"^\s*\d+\.\s", text, re.MULTILINE)),
    }


def main_cli() -> int:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    main.app.dependency_overrides[get_current_user] = lambda: lv.USER
    for p in [
        patch_main("check_and_increment", lambda *a, **k: True),
        patch_main("check_burst_guard", lambda *a, **k: True),
        patch_main("list_conversation_files", lambda *a, **k: []),
        patch_main("_maybe_generate_title", lambda **k: None),
    ]:
        p.start()
    client = TestClient(main.app)
    rows = []
    for i, q in enumerate(QUESTIONS, 1):
        try:
            res = lv.call(client, q, protocol="2", canary="all")
        except Exception as exc:  # noqa: BLE001
            rows.append({"q": q, "error": f"{type(exc).__name__}: {exc}"})
            print(f"[{i}] ERROR {q}: {exc}", flush=True)
            continue
        text = lv.final_text(res)
        done = lv.done_frame(res)
        arts = [a.get("type") for a in (done.get("artifacts") or []) if isinstance(a, dict)]
        ask = any(f.get("type") == "ask_user_question" for f in res["frames"])
        t = res["telemetry"]
        row = {
            "q": q,
            "http": res["http"],
            "seconds": res["seconds"],
            "model": t.get("actual_model"),
            "planner": {k: t.get(k) for k in ("detail_profile", "visual_aid", "intent", "route_intent") if k in t},
            "artifacts": arts,
            "ask_user": ask,
            "segments": lv.seg_types(res),
            **measure(text),
            "answer": text,
        }
        rows.append(row)
        print(f"[{i}] {q} -> words={row['words']} h2={row['h2']} ascii={row['ascii_blocks']} code={row['code_blocks']} "
              f"tables={row['md_tables']} artifacts={arts} ask={ask} ({row['seconds']}s)", flush=True)
        time.sleep(2)
    (out_dir / "capability-probe.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    ok = [r for r in rows if "error" not in r]
    n = len(ok) or 1
    lines = ["# Probe kapabilitas — jawaban nyata (canary all, incognito)", "",
             f"Sampel: {len(ok)}/{len(rows)}", "",
             "| Pertanyaan | Kata | H2 | ASCII | Code | Tabel | Artifact | ask_user |", "|---|---|---|---|---|---|---|---|"]
    for r in ok:
        lines.append(f"| {r['q']} | {r['words']} | {r['h2']} | {r['ascii_blocks']} | {r['code_blocks']} | {r['md_tables']} | "
                     f"{', '.join(r['artifacts']) or '-'} | {'ya' if r['ask_user'] else '-'} |")
    lines += ["", f"- Rata-rata kata: {sum(r['words'] for r in ok) / n:.0f}",
              f"- Jawaban dengan diagram ASCII: {sum(1 for r in ok if r['ascii_blocks'])}/{len(ok)}",
              f"- Jawaban dengan code block: {sum(1 for r in ok if r['code_blocks'])}/{len(ok)}",
              f"- Jawaban dengan tabel markdown: {sum(1 for r in ok if r['md_tables'])}/{len(ok)}",
              f"- Jawaban dengan artifact: {sum(1 for r in ok if r['artifacts'])}/{len(ok)}",
              f"- ask_user: {sum(1 for r in ok if r['ask_user'])}/{len(ok)}"]
    (out_dir / "capability-probe.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[-6:]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main_cli())
