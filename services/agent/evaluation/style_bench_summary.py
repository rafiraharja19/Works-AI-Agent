"""Ringkas keluaran style_bench (JSONL) per kelompok tugas tanpa memanggil jaringan.

Pemakaian (dari Backend/ai): python evaluation/style_bench_summary.py results/style-bench-baseline.jsonl [--out ringkasan.json]
"""

from __future__ import annotations

import argparse
import json
import statistics as st
from collections import defaultdict
from pathlib import Path

GROUPS = {
    "sederhana": {"POL-01", "POL-08", "POL-12"},
    "penjelasan": {"POL-02", "POL-03", "POL-20", "POL-24"},
    "hitungan": {"POL-21", "POL-22"},
    "adaptasi": {"POL-14", "POL-15", "POL-23"},
    "sumber_alat": {"POL-17", "POL-18"},
    "penulisan": {"POL-07", "POL-09", "POL-16"},
}


def summarize(rows: list[dict]) -> dict:
    ok = [r for r in rows if not r.get("error") and r.get("metrics")]
    out: dict = {"turns": len(rows), "errors": len(rows) - len(ok)}
    if not ok:
        return out
    m = [r["metrics"] for r in ok]
    hs = [x.get("heading_stats") or {} for x in m]
    ml = [x.get("math_layout") or {} for x in m]
    steps = sum(x.get("step", 0) for x in ml)
    limited = [x for x in m if x.get("limits")]
    out.update({
        "words_median": st.median(x.get("words", 0) for x in m),
        "chars_median": st.median(x.get("chars", 0) for x in m),
        "with_headings": sum(1 for h in hs if h.get("headings")),
        "h1_turns": sum(1 for h in hs if h.get("h1")),
        "thin_headings": sum(h.get("thin", 0) for h in hs),
        "headings_total": sum(h.get("headings", 0) for h in hs),
        "numbered_level_mixed": sum(1 for h in hs if h.get("numbered_level_mixed")),
        "display_blocks": sum(x.get("display", 0) for x in ml),
        "step_blocks": steps,
        "step_reason_ratio": round(sum(x.get("reason", 0) for x in ml) / steps, 3) if steps else None,
        "progress_opener": sum(1 for x in m if x.get("progress_opener")),
        "generic_closing_offer": sum(1 for x in m if x.get("generic_closing_offer")),
        "star_rating": sum(1 for x in m if x.get("star_rating")),
        "bold_per_40_median": round(st.median(x.get("bold_per_40_words", 0) for x in m), 2),
        "limit_turns": len(limited),
        "limit_ok": sum(1 for x in limited if all(v.get("ok", True) for v in (x.get("limit_compliance") or {}).values()
                                                     if isinstance(v, dict))),
    })
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    rows = [json.loads(line) for line in args.path.read_text(encoding="utf-8").splitlines() if line.strip()]
    report = {"all": summarize(rows), "by_group": {}, "by_pol": {}}
    by_pol: dict[str, list] = defaultdict(list)
    for row in rows:
        by_pol[row.get("pol", "?")].append(row)
    for group, pols in GROUPS.items():
        report["by_group"][group] = summarize([r for p in pols for r in by_pol.get(p, [])])
    for pol in sorted(by_pol):
        report["by_pol"][pol] = summarize(by_pol[pol])
    text = json.dumps(report, ensure_ascii=False, indent=1)
    if args.out:
        args.out.write_text(text, encoding="utf-8")
    print(json.dumps({"all": report["all"], "by_group": report["by_group"]}, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
