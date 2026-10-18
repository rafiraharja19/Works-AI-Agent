"""Bangun paket review buta Codex dari hasil `pipeline_bench.py` (pipeline produksi penuh).

Berbeda dari `build_human_review_packet.py` (evidence pencarian per kasus), tiap respons pipeline punya hasil pencarian
sendiri, sehingga sumber disertakan per respons pada field `sources` (nomor `n` sitasi merujuk daftar itu). Kunci
(model per blind id, cek deterministik, gate) ditulis TERPISAH dan tidak boleh dibuka reviewer.

Pemakaian (dari Backend/ai/evaluation):
    python build_pipeline_packet.py --results results/pipeline-final5.jsonl --tag p12-final --cases HR-001,HR-002
Keluaran: ../../../.orchestration/review-work/<packet>/packet.json, results/human-review-<tag>-key.json,
dan entri di review-work/MANIFEST.json (agar `run_pending_reviews.py --only <tag>` dapat dipakai).
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from run_baseline import load_cases, load_rubric

EVAL_DIR = Path(__file__).resolve().parent
ROOT = EVAL_DIR.parents[2]
WORK = ROOT / ".orchestration" / "review-work"
RESULTS = EVAL_DIR / "results"
M31, M35 = "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"


def load_rows(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def build(results: Path, tag: str, only: set[str] | None) -> dict:
    rows = [r for r in load_rows(results) if r.get("output") and not r.get("stream_error")]
    cases = {c["id"]: c for c in load_cases()}
    rubric = load_rubric()
    by_case: dict[str, dict[tuple[str, int], dict]] = {}
    for row in rows:
        by_case.setdefault(row["case_id"], {})[(row["model"], row["rep"])] = row

    packet_cases, key, key_pairs = [], {}, {}
    for case_id in sorted(by_case):
        if only and case_id not in only:
            continue
        case = cases[case_id]
        pairs = []
        for rep in sorted({rep for (_, rep) in by_case[case_id]}):
            a, b = by_case[case_id].get((M31, rep)), by_case[case_id].get((M35, rep))
            if not a or not b:
                continue
            flip = int(hashlib.sha256(f"{tag}:{case_id}:{rep}".encode()).hexdigest(), 16) % 2 == 1  # posisi A/B diacak, dapat diulang
            first, second = (b, a) if flip else (a, b)
            sides = {}
            for label, row in (("A", first), ("B", second)):
                sides[label] = {
                    "blind_id": "S-" + hashlib.sha256(f"{tag}:{row['case_id']}:{row['model']}:{row['rep']}".encode()).hexdigest()[:16],
                    "response": row["output"],
                    "sources": [{"n": s.get("n"), "title": s.get("title"), "url": s.get("url"), "snippet": s.get("snippet")} for s in row.get("web_sources", [])],
                }
                key[sides[label]["blind_id"]] = {
                    "case_id": row["case_id"], "task_class": row.get("task_class") or cases[row["case_id"]]["task_class"], "model": row["model"],
                    "repetition": row["rep"], "pair_id": f"{case_id}-P{rep}", "label": label,
                    "deterministic_critical_flags": row.get("critical_failures") or [], "check_status": row.get("check_status"), "gate": row.get("gate"), "judge": None,
                }
            key_pairs[f"{case_id}-P{rep}"] = {"case_id": case_id, "repetition": rep, "A": sides["A"]["blind_id"], "B": sides["B"]["blind_id"]}
            pairs.append({"pair_id": f"{case_id}-P{rep}", "A": sides["A"], "B": sides["B"]})
        if not pairs:
            continue
        packet_cases.append({
            "case_id": case_id,
            "prompt": case["prompt"],
            "expected_behaviors": case["expected"].get("behaviors", []),
            "risk": case.get("risk"),
            "evidence": {
                "file_fixtures": [],
                "web_searches": [],
                "note": "Sumber web tiap respons ada pada field `sources` di dalam A/B; nomor sitasi [n] merujuk daftar `sources` respons itu.",
            },
            "pairs": pairs,
        })
    content = {"cases": packet_cases}
    packet_id = hashlib.sha256(json.dumps(content, ensure_ascii=False).encode()).hexdigest()[:10]
    out_dir = WORK / packet_id
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "packet.json").write_text(json.dumps({"packet": packet_id, "rubric": rubric, "cases": packet_cases}, ensure_ascii=False, indent=1), encoding="utf-8")
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f"human-review-{tag}-key.json").write_text(
        json.dumps({"packet": packet_id, "selection": sorted(only) if only else "all", "seed": tag, "samples": key, "pairs": key_pairs}, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    manifest_path = WORK / "MANIFEST.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    manifest[tag] = {"packet": packet_id, "cases": [c["case_id"] for c in packet_cases], "pairs": sum(len(c["pairs"]) for c in packet_cases)}
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"packet": packet_id, "tag": tag, "cases": len(packet_cases), "pairs": manifest[tag]["pairs"], "samples": len(key), "dir": str(out_dir)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--cases", help="daftar case id dipisah koma (default: semua)")
    args = parser.parse_args(argv)
    only = set(args.cases.split(",")) if args.cases else None
    print(json.dumps(build(args.results, args.tag, only), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
