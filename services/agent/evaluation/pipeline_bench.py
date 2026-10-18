"""Benchmark kelas tugas lewat PIPELINE PRODUKSI penuh (planner + gate + web + segmen), model dipaksa per run.

Berbeda dari ``benchmark_models.py`` (yang memanggil prompt+model langsung), skrip ini memanggil aplikasi FastAPI asli
(`/api/chat/stream`) sehingga hasil mencakup quality gate, repair, sumber web nyata, dan pemblokiran. Auth/DB dipalsukan
(incognito, dependency override) seperti ``live_verify.py``; model Gemini dan Tavily NYATA.

Pemakaian (dari Backend/ai): python evaluation/pipeline_bench.py --class high_risk --class current_web --reps 1 --out results/pipeline-a.jsonl
Tiap baris JSONL = satu sampel: jawaban akhir, cek deterministik (checker v2), gate, telemetry ringkas, sumber web (metadata).
"""

from __future__ import annotations

import argparse
import contextlib
import dataclasses
import hashlib
import io
import json
import os
import sys
import time
from pathlib import Path
from unittest import mock

AI_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import live_verify as lv  # noqa: E402
import main  # noqa: E402
import router as router_module  # noqa: E402
from test_support_patching import patch_main  # noqa: E402
from auth import get_current_user  # noqa: E402
from benchmark_models import evaluate_generated_output  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from run_baseline import load_cases, load_rubric  # noqa: E402

MODELS = ("gemini-3.1-flash-lite", "gemini-3.5-flash-lite")


def blind_id(case_id: str, model: str, rep: int, salt: str) -> str:
    return "P-" + hashlib.sha256(f"{salt}:{case_id}:{model}:{rep}".encode()).hexdigest()[:6]


def history_form(case: dict) -> str:
    turns = []
    for turn in (case.get("context") or {}).get("history") or []:
        role = "model" if turn.get("role") in {"assistant", "model", "bot"} else "user"
        turns.append({"role": role, "text": turn.get("text", "")})
    return json.dumps(turns, ensure_ascii=False)


def run_sample(client: TestClient, case: dict, model: str, rubric: dict) -> dict:
    original = router_module.classify_message

    def forced(*args, **kwargs):
        route = original(*args, **kwargs)
        return dataclasses.replace(route, model=model, fallback_model=None) if dataclasses.is_dataclass(route) else route

    buffer = io.StringIO()
    started = time.perf_counter()
    # Fixture "web_search_unavailable": Tavily gagal/kosong (mensimulasikan gangguan penyedia), pipeline harus tetap jujur soal kesegaran.
    outage = "web_search_unavailable" in ((case.get("tools") or {}).get("fixtures") or [])
    web_patch = mock.patch("web_search._tavily_request", lambda *a, **k: {}) if outage else contextlib.nullcontext()
    with web_patch, patch_main("classify_message", forced), mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}), contextlib.redirect_stdout(buffer):
        response = client.post(
            "/api/chat/stream",
            data={"message": case["prompt"], "incognito": "true", "history": history_form(case)},
            headers={"X-Response-Protocol": "2"},
        )
    frames = lv.sse_frames(response.text)
    stream_error = next((f.get("message") for f in frames if f.get("type") in {"error", "response_error"}), None)
    telemetry = (lv.parse_lines(buffer.getvalue().splitlines()) or [{}])[-1]
    result = {"frames": frames, "telemetry": telemetry, "http": response.status_code}
    text = lv.final_text(result)
    done = lv.done_frame(result)
    evaluated = evaluate_generated_output(case, text, rubric)
    gate = telemetry.get("quality_gate") or {}
    return {
        "case_id": case["id"],
        "task_class": case["task_class"],
        "model": model,
        "http": response.status_code,
        "seconds": round(time.perf_counter() - started, 1),
        "stream_error": stream_error,
        "output": text,
        "check_status": evaluated.get("status"),
        "critical_failures": evaluated.get("critical_failures") or [],
        "check_detail": evaluated.get("checks") or evaluated.get("check_results"),
        "gate": {k: gate.get(k) for k in ("level", "outcome", "repaired", "first_failed", "final_failed", "verification")},
        "tools": lv.tool_names(result),
        "finish_reason": telemetry.get("finish_reason"),
        "web_sources": [
            {"n": s.get("n"), "domain": s.get("domain"), "tier": s.get("source_tier"), "date_hint": s.get("date_hint"), "title": s.get("title"), "url": s.get("url"), "snippet": (s.get("snippet") or "")[:3000]}
            for s in (done.get("web_sources") or [])
        ],
        "segments": lv.seg_types(result),
    }


def main_cli(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--class", dest="classes", action="append", required=True)
    parser.add_argument("--case-id", action="append", dest="case_ids")
    parser.add_argument("--model", choices=MODELS)
    parser.add_argument("--reps", type=int, default=1)
    parser.add_argument("--rep-from", type=int, default=1)
    parser.add_argument("--salt", default="p12")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)

    rubric = load_rubric()
    cases = [c for c in load_cases() if c["task_class"] in args.classes and (not args.case_ids or c["id"] in args.case_ids)]
    done_keys = set()
    if args.out.exists():
        for line in args.out.read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                done_keys.add((r["case_id"], r["model"], r["rep"]))

    main.app.dependency_overrides[get_current_user] = lambda: lv.USER
    patches = [
        patch_main("check_and_increment", lambda *a, **k: True),
        patch_main("check_burst_guard", lambda *a, **k: True),
        patch_main("list_conversation_files", lambda *a, **k: []),
        patch_main("_maybe_generate_title", lambda **k: None),
    ]
    for p in patches:
        p.start()
    client = TestClient(main.app)
    sys.stdout.reconfigure(encoding="utf-8")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    try:
        for case in cases:
            for model in ((args.model,) if args.model else MODELS):
                for rep in range(args.rep_from, args.rep_from + args.reps):
                    if (case["id"], model, rep) in done_keys:
                        continue
                    record = None
                    infra_attempts = 0
                    for attempt in range(1, 4):  # kegagalan infrastruktur (galat stream/API sementara) tidak dihitung sebagai kualitas
                        try:
                            record = run_sample(client, case, model, rubric)
                        except Exception as exc:  # noqa: BLE001
                            record = {"case_id": case["id"], "model": model, "error": f"{type(exc).__name__}: {exc}", "output": ""}
                        if not record.get("stream_error") and not record.get("error"):
                            break
                        infra_attempts += 1
                        print(f"  (infra {attempt}: {record.get('stream_error') or record.get('error')}; ulang)", flush=True)
                    record["infra_retries"] = infra_attempts
                    record["rep"] = rep
                    record["blind_id"] = blind_id(case["id"], model, rep, args.salt)
                    with args.out.open("a", encoding="utf-8") as handle:
                        handle.write(json.dumps(record, ensure_ascii=False) + "\n")
                    print(f"{case['id']} {model[-14:]} r{rep}: {record.get('check_status')} crit={record.get('critical_failures')} gate={((record.get('gate') or {}).get('outcome'))} {record.get('seconds')}s", flush=True)
    finally:
        for p in patches:
            p.stop()
        main.app.dependency_overrides.pop(get_current_user, None)
    return 0


if __name__ == "__main__":
    raise SystemExit(main_cli())
