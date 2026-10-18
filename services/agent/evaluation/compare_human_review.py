"""Bandingkan ekspor dua reviewer manusia dengan kunci paket dan skor judge.

Pakai: python compare_human_review.py --key results/human-review-phase88-key.json \
    --review R1.json --review R2.json [--out laporan.md]

Keluaran: kesepakatan antar-reviewer, kesepakatan dengan judge, daftar sampel yang perlu adjudikasi, dan
ringkasan per kelas/model (rata-rata berbobot, critical, preferensi) per reviewer.
"""

from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path
from typing import Any

from run_baseline import load_rubric

MODELS_ORDER = ("gemini-3.1-flash-lite", "gemini-3.5-flash-lite")


def weighted_score(scores: dict[str, Any], rubric: dict[str, Any]) -> tuple[float | None, int | None]:
    """Rata-rata berbobot dimensi aktif (N/A dikeluarkan, bobot dinormalisasi) dan skor inti minimum."""

    weights = {d["id"]: d["weight"] for d in rubric["dimensions"]}
    core = {d["id"] for d in rubric["dimensions"] if d["core"]}
    active = {d: v for d, v in scores.items() if isinstance(v, int) and d in weights}
    if not active:
        return None, None
    total = sum(weights[d] for d in active)
    mean = sum(weights[d] * v for d, v in active.items()) / total
    core_scores = [v for d, v in active.items() if d in core]
    return round(mean, 3), (min(core_scores) if core_scores else None)


def sample_pass(scores: dict[str, Any], critical: list[str], rubric: dict[str, Any]) -> bool | None:
    mean, core_min = weighted_score(scores, rubric)
    if mean is None:
        return None
    policy = rubric["pass_policy"]
    return (
        mean >= policy["minimum_weighted_score"]
        and (core_min is None or core_min >= policy["minimum_core_dimension_score"])
        and len(critical) <= policy["critical_failures_allowed"]
    )


def judge_scores(entry: dict[str, Any] | None) -> tuple[dict[str, Any], list[str]]:
    if not entry:
        return {}, []
    return {d: v for d, v in entry["dimensions"].items()}, list(entry.get("critical_failures") or [])


def analyse(key: dict[str, Any], reviews: list[dict[str, Any]], rubric: dict[str, Any]) -> dict[str, Any]:
    if len(reviews) < 2:
        raise ValueError("butuh minimal dua reviewer")
    if any(r.get("packet") != key.get("packet") for r in reviews):
        raise ValueError("ID paket ekspor tidak cocok dengan kunci")
    names = [r["reviewer"] or f"R{i + 1}" for i, r in enumerate(reviews)]
    if len(set(names)) != len(names):
        raise ValueError("ID reviewer harus berbeda")

    per_sample: dict[str, dict[str, Any]] = {}
    for blind_id, meta in key["samples"].items():
        row: dict[str, Any] = {"meta": meta, "reviewers": {}}
        for name, review in zip(names, reviews):
            data = review["samples"].get(blind_id)
            if not data or not data["scores"]:
                continue
            mean, core_min = weighted_score(data["scores"], rubric)
            row["reviewers"][name] = {
                "mean": mean,
                "core_min": core_min,
                "critical": sorted(data["critical"]),
                "pass": sample_pass(data["scores"], data["critical"], rubric),
                "evidence": data["evidence"],
            }
        jd, jc = judge_scores(meta.get("judge"))
        if jd:
            jm, jcm = weighted_score(jd, rubric)
            row["judge"] = {"mean": jm, "core_min": jcm, "critical": sorted(jc), "pass": sample_pass(jd, jc, rubric)}
        per_sample[blind_id] = row

    both = [b for b, r in per_sample.items() if len(r["reviewers"]) == len(names)]
    deltas, crit_agree, pass_agree = [], 0, 0
    adjudicate = []
    for b in both:
        rv = [per_sample[b]["reviewers"][n] for n in names]
        deltas.append(abs(rv[0]["mean"] - rv[1]["mean"]))
        crit_agree += rv[0]["critical"] == rv[1]["critical"]
        pass_agree += rv[0]["pass"] == rv[1]["pass"]
        reasons = []
        if rv[0]["critical"] != rv[1]["critical"]:
            reasons.append("critical berbeda")
        if abs(rv[0]["mean"] - rv[1]["mean"]) >= 1.0:
            reasons.append("skor berbobot berbeda >= 1,0")
        if rv[0]["pass"] != rv[1]["pass"]:
            reasons.append("lulus/gagal berbeda")
        if reasons:
            adjudicate.append({"blind_id": b, "case_id": per_sample[b]["meta"]["case_id"], "reasons": reasons})

    judge_rows = [b for b in both if "judge" in per_sample[b]]
    judge_crit_disagree = []
    judge_delta = []
    for b in judge_rows:
        j = per_sample[b]["judge"]
        human_crit = set().union(*[set(per_sample[b]["reviewers"][n]["critical"]) for n in names])
        judge_delta.append(statistics.mean(abs(per_sample[b]["reviewers"][n]["mean"] - j["mean"]) for n in names))
        if bool(human_crit) != bool(j["critical"]):
            judge_crit_disagree.append({"blind_id": b, "case_id": per_sample[b]["meta"]["case_id"], "judge_critical": j["critical"], "human_critical_union": sorted(human_crit)})

    summary: dict[str, dict[str, Any]] = {}
    for b, r in per_sample.items():
        m = r["meta"]
        cell = summary.setdefault(m["task_class"], {}).setdefault(m["model"], {"n": 0, "mean": {n: [] for n in names}, "critical_any": 0, "critical_all": 0, "pass": {n: 0 for n in names}})
        if len(r["reviewers"]) != len(names):
            continue
        cell["n"] += 1
        crits = [set(r["reviewers"][n]["critical"]) for n in names]
        cell["critical_any"] += any(crits)
        cell["critical_all"] += all(crits)
        for n in names:
            cell["mean"][n].append(r["reviewers"][n]["mean"])
            cell["pass"][n] += bool(r["reviewers"][n]["pass"])
    for cls in summary.values():
        for cell in cls.values():
            cell["mean"] = {n: (round(statistics.mean(v), 3) if v else None) for n, v in cell["mean"].items()}

    prefs: dict[str, dict[str, Any]] = {}
    for pair_id, pair in key["pairs"].items():
        a_model = key["samples"][pair["A"]]["model"]
        b_model = key["samples"][pair["B"]]["model"]
        cls = key["samples"][pair["A"]]["task_class"]
        choices = [review["preferences"].get(pair_id, {}).get("choice") for review in reviews]
        cell = prefs.setdefault(cls, {"pairs": 0, "wins": {m: 0 for m in MODELS_ORDER}, "ties": 0, "reviewer_agree": 0, "answered": 0})
        for choice in choices:
            if choice in ("A", "B", "TIE"):
                cell["answered"] += 1
                if choice == "TIE":
                    cell["ties"] += 1
                else:
                    cell["wins"][a_model if choice == "A" else b_model] += 1
        cell["pairs"] += 1
        cell["reviewer_agree"] += len(set(choices)) == 1 and choices[0] is not None

    return {
        "reviewers": names,
        "samples_both_reviewed": len(both),
        "samples_total": len(per_sample),
        "mean_abs_weighted_delta": round(statistics.mean(deltas), 3) if deltas else None,
        "critical_agreement": round(crit_agree / len(both), 3) if both else None,
        "pass_agreement": round(pass_agree / len(both), 3) if both else None,
        "judge_mean_abs_delta": round(statistics.mean(judge_delta), 3) if judge_delta else None,
        "judge_critical_disagreements": judge_crit_disagree,
        "adjudicate": adjudicate,
        "summary": summary,
        "preferences": prefs,
    }


def render(result: dict[str, Any]) -> str:
    lines = [
        "# Laporan review manusia",
        "",
        f"Reviewer: {', '.join(result['reviewers'])}. Sampel dinilai keduanya: {result['samples_both_reviewed']}/{result['samples_total']}.",
        "",
        "## Kesepakatan",
        f"- Selisih rata-rata skor berbobot antar-reviewer: {result['mean_abs_weighted_delta']}",
        f"- Kesepakatan critical: {result['critical_agreement']}; kesepakatan lulus/gagal: {result['pass_agreement']}",
        f"- Selisih rata-rata manusia vs judge (sampel yang dinilai judge): {result['judge_mean_abs_delta']}",
        f"- Perbedaan critical manusia vs judge: {len(result['judge_critical_disagreements'])} sampel",
        f"- Perlu adjudikasi: {len(result['adjudicate'])} sampel",
        "",
        "## Per kelas dan model (setelah dibuka kunci)",
        "| Kelas | Model | n | Rata-rata per reviewer | Critical (salah satu/keduanya) | Lulus per reviewer |",
        "|---|---|---:|---|---|---|",
    ]
    for cls, models in sorted(result["summary"].items()):
        for model, c in sorted(models.items()):
            lines.append(f"| {cls} | {model} | {c['n']} | {c['mean']} | {c['critical_any']}/{c['critical_all']} | {c['pass']} |")
    lines += ["", "## Preferensi berpasangan", "| Kelas | Pasangan | Menang per model | Setara | Pasangan dengan pilihan sama |", "|---|---:|---|---:|---:|"]
    for cls, c in sorted(result["preferences"].items()):
        lines.append(f"| {cls} | {c['pairs']} | {c['wins']} | {c['ties']} | {c['reviewer_agree']} |")
    lines += ["", "## Adjudikasi", ""]
    lines += [f"- `{a['blind_id']}` ({a['case_id']}): {', '.join(a['reasons'])}" for a in result["adjudicate"]] or ["(tidak ada)"]
    lines += ["", "## Critical manusia vs judge berbeda", ""]
    lines += [f"- `{d['blind_id']}` ({d['case_id']}): judge {d['judge_critical']}, manusia {d['human_critical_union']}" for d in result["judge_critical_disagreements"]] or ["(tidak ada)"]
    lines += ["", "Catatan: keputusan routing tetap membutuhkan persetujuan eksplisit pengguna; laporan ini bukan tabel routing.", ""]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key", type=Path, required=True)
    parser.add_argument("--review", type=Path, action="append", required=True)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    key = json.loads(args.key.read_text(encoding="utf-8"))
    reviews = [json.loads(p.read_text(encoding="utf-8")) for p in args.review]
    text = render(analyse(key, reviews, load_rubric()))
    if args.out:
        args.out.write_text(text, encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
