"""Pindai korpus jawaban benchmark dengan verifier perhitungan Phase 6 (offline, tanpa API).

Tujuan: bukti bahwa (1) verifier tidak memberi positif palsu pada jawaban benar dan (2) menangkap kesalahan
aritmetika yang diketahui (mis. CA-004 3.5 rep 2). Keluaran: ringkasan status per kelas + daftar sampel `failed`.

Pemakaian (dari Backend/ai/evaluation): python gate_corpus.py [--out laporan.md]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

EVAL_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(EVAL_DIR.parent))

from calculation_verifier import verify_answer  # noqa: E402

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
# Sampel yang diketahui salah secara aritmetika (critical menurut review Codex/Claude Phase 4/103).
KNOWN_ARITHMETIC_ERRORS = {("CA-004", "gemini-3.5-flash-lite", "2")}


def scan() -> tuple[Counter, dict[str, Counter], list[tuple[str, str, str, list[str]]], int]:
    seen: set[str] = set()
    totals: Counter = Counter()
    by_class: dict[str, Counter] = defaultdict(Counter)
    flagged: list[tuple[str, str, str, list[str]]] = []
    for name in GENERATION_FILES:
        path = EVAL_DIR / "results" / name
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            if row.get("status") != "VALID" or row["sample_key"] in seen:
                continue
            seen.add(row["sample_key"])
            result = verify_answer(row["sanitized_output"], calculation_required=row["task_class"] == "calculation")
            totals[result.status] += 1
            by_class[row["task_class"]][result.status] += 1
            if result.failed:
                flagged.append((row["case_id"], row["model"], str(row["repetition"]), result.issues[:3]))
    return totals, by_class, flagged, len(seen)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    totals, by_class, flagged, n = scan()
    known_hit = {(c, m, r) for c, m, r, _ in flagged} & KNOWN_ARITHMETIC_ERRORS
    unexpected = [f for f in flagged if (f[0], f[1], f[2]) not in KNOWN_ARITHMETIC_ERRORS]
    lines = [
        "# Pindai korpus verifier perhitungan (Phase 6)",
        "",
        f"- Sampel unik: {n}",
        f"- Status: {dict(totals)}",
        f"- Kesalahan aritmetika yang diketahui tertangkap: {len(known_hit)}/{len(KNOWN_ARITHMETIC_ERRORS)}",
        f"- Bendera lain (perlu ditinjau sebagai kemungkinan positif palsu): {len(unexpected)}",
        "",
        "| Kelas | verified | failed | NOT VERIFIED | not_applicable |",
        "|---|---:|---:|---:|---:|",
    ]
    for cls, counter in sorted(by_class.items()):
        lines.append(
            f"| {cls} | {counter['verified']} | {counter['failed']} | {counter['NOT VERIFIED']} | {counter['not_applicable']} |"
        )
    lines += ["", "## Sampel `failed`", ""]
    for case, model, rep, issues in flagged:
        lines.append(f"- {case} {model} r{rep}: {'; '.join(i[:90] for i in issues)}")
    text = "\n".join(lines) + "\n"
    if args.out:
        args.out.write_text(text, encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print("\n".join(lines[:8]))
    return 0 if known_hit == KNOWN_ARITHMETIC_ERRORS and not unexpected else 1


if __name__ == "__main__":
    raise SystemExit(main())
