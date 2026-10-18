"""Regresi offline Phase 5: kualitas deterministik model hasil routing produksi vs routing lama.

Untuk tiap kasus benchmark, routing registry (produksi) dan routing lama (panjang teks) menentukan
satu model; hasil deterministik sampel yang SUDAH ADA untuk model itu (generasi terbaru per kasus)
dibandingkan. Tidak memanggil API. Keluaran: laporan markdown singkat + kode keluar 1 bila routing
baru menambah critical deterministik atau menurunkan tingkat lulus deterministik total.

Pemakaian (dari Backend/ai/evaluation): python route_regression.py [--out laporan.md]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

EVAL_DIR = Path(__file__).resolve().parent
AI_DIR = EVAL_DIR.parent
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(EVAL_DIR))

import model_registry as reg  # noqa: E402
from router import classify_message, select_model, classify_complexity, classify_intent  # noqa: E402
from run_baseline import evaluate_response, load_cases, load_rubric  # noqa: E402

# Urutan sumber: yang lebih akhir menimpa yang lebih awal (per kasus).
GENERATION_FILES = (
    "phase87-final-generations.jsonl",
    "phase88-generations.jsonl",
    "phase90-generations.jsonl",
    "phase91-generations.jsonl",
    "phase92-generations.jsonl",
    "phase93-generations.jsonl",
    "phase99-gen.jsonl",
    "phase100-gen.jsonl",
)


def load_latest_samples() -> dict[str, dict[str, list[dict]]]:
    """case_id -> model -> sampel VALID dari berkas generasi terbaru yang memuat kasus itu."""

    latest: dict[str, tuple[int, dict[str, list[dict]]]] = {}
    for order, name in enumerate(GENERATION_FILES):
        path = EVAL_DIR / "results" / name
        if not path.exists():
            continue
        per_case: dict[str, dict[str, list[dict]]] = defaultdict(lambda: defaultdict(list))
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            if row.get("status") != "VALID":
                continue
            per_case[row["case_id"]][row["model"]].append(row)
        for case_id, by_model in per_case.items():
            latest[case_id] = (order, dict(by_model))
    return {case_id: by_model for case_id, (_, by_model) in latest.items()}


def legacy_route_model(case: dict) -> str:
    intent = classify_intent(case["prompt"], has_file=bool(case.get("files")))
    return select_model(classify_complexity(case["prompt"], intent, has_file=bool(case.get("files"))))


def evaluate(samples: list[dict], case: dict, rubric: dict) -> tuple[int, int, int]:
    passed = critical = 0
    for row in samples:
        result = evaluate_response(case, row["sanitized_output"], rubric=rubric)
        passed += result["status"] == "PASS"
        critical += bool(result.get("critical_failures"))
    return len(samples), passed, critical


def run() -> tuple[str, bool]:
    rubric = load_rubric()
    cases = load_cases()
    samples = load_latest_samples()
    totals = {"registry": [0, 0, 0], "legacy": [0, 0, 0]}
    rows = []
    for case in cases:
        files = len(case.get("files", []))
        route = classify_message(case["prompt"], has_file=files > 0, file_count=files)
        legacy = legacy_route_model(case)
        by_model = samples.get(case["id"], {})
        reg_stats = evaluate(by_model.get(route.model, []), case, rubric)
        leg_stats = evaluate(by_model.get(legacy, []), case, rubric)
        for key, stats in (("registry", reg_stats), ("legacy", leg_stats)):
            for i in range(3):
                totals[key][i] += stats[i]
        rows.append((case["id"], route.task_class, route.model, reg_stats, legacy, leg_stats))

    def rate(t):
        return (t[1] / t[0]) if t[0] else 0.0

    ok = totals["registry"][2] <= totals["legacy"][2] and rate(totals["registry"]) >= rate(totals["legacy"]) - 1e-9
    lines = [
        "# Regresi routing Phase 5 (offline, deterministik)",
        "",
        f"- Routing registry: n={totals['registry'][0]}, lulus={totals['registry'][1]} ({rate(totals['registry']):.1%}), critical={totals['registry'][2]}",
        f"- Routing lama:     n={totals['legacy'][0]}, lulus={totals['legacy'][1]} ({rate(totals['legacy']):.1%}), critical={totals['legacy'][2]}",
        f"- Hasil: {'LULUS (tidak ada regresi)' if ok else 'GAGAL (registry lebih buruk)'}",
        "",
        "| Kasus | Kelas routing | Model registry | n/lulus/crit | Model lama | n/lulus/crit |",
        "|---|---|---|---|---|---|",
    ]
    for cid, cls, model, rs, legacy, ls in rows:
        lines.append(f"| {cid} | {cls} | {model} | {rs[0]}/{rs[1]}/{rs[2]} | {legacy} | {ls[0]}/{ls[1]}/{ls[2]} |")
    return "\n".join(lines) + "\n", ok


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    report, ok = run()
    if args.out:
        args.out.write_text(report, encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print("\n".join(report.splitlines()[:6]))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
