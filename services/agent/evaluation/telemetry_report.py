"""Laporan observability + evaluasi gate canary dari log telemetry (Phase 12). Tanpa jaringan, tanpa konten sensitif.

Sumber: baris log ``[response_telemetry] {json}`` yang dicetak ``ResponseTelemetry.emit`` (hanya metadata: kode pemeriksaan,
jumlah, model, status; tidak ada isi pesan/jawaban). Umpan balik pengguna opsional dari ekspor jumlah (bukan isi komentar).

Metrik per kohort (``canary`` vs ``legacy``): critical-proxy (jawaban diblokir gate + error), kelengkapan (finish reason/status),
model/fallback, keberhasilan pencarian, kegagalan sitasi, fallback artifact, interupsi, dan umpan balik negatif.
Kualitas inti (rata-rata rubrik) TIDAK dapat diukur dari telemetry: gate canary menandainya ``NOT_MEASURED`` dan memerlukan
review sampel terpisah.

Pemakaian: python telemetry_report.py --log render.log [--log ...] [--feedback feedback.json] [--days 7] [--out laporan.md]
feedback.json: {"canary": {"up": 120, "down": 9}, "legacy": {"up": 130, "down": 10}}
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable, Optional

MARKER = "[response_telemetry] "
MIN_RESPONSES = 100
MIN_DAYS = 7
MIN_FEEDBACK = 100
FEEDBACK_MAX_DELTA_PP = 2.0


def parse_lines(lines: Iterable[str]) -> list[dict[str, Any]]:
    rows = []
    for line in lines:
        idx = line.find(MARKER)
        if idx == -1:
            continue
        try:
            payload = json.loads(line[idx + len(MARKER):])
        except json.JSONDecodeError:
            continue
        if isinstance(payload, dict):
            rows.append(payload)
    return rows


def cohort_of(row: dict[str, Any]) -> str:
    return str((row.get("rollout") or {}).get("cohort") or "unknown")


def eligible(row: dict[str, Any]) -> bool:
    """Respons yang layak dihitung: request chat teks yang selesai diproses (bukan jeda menunggu jawaban pengguna)."""

    return row.get("status") != "paused" and row.get("task_kind") != "IMAGE_GEN"


def _rate(n: int, d: int) -> Optional[float]:
    return round(100.0 * n / d, 2) if d else None


def summarize(rows: list[dict[str, Any]]) -> dict[str, Any]:
    rows = [r for r in rows if eligible(r)]
    total = len(rows)
    status = Counter(str(r.get("status")) for r in rows)
    finish = Counter(str(r.get("finish_reason")) for r in rows)
    models = Counter(str(r.get("actual_model")) for r in rows)
    fallback = sum(1 for r in rows if r.get("fallback_used"))
    blocked = sum(1 for r in rows if (r.get("quality_gate") or {}).get("outcome") == "blocked")
    web_rows = [r for r in rows if ((r.get("quality_gate") or {}).get("web") or {}).get("calls", 0) > 0]
    web_ok = sum(1 for r in web_rows if ((r["quality_gate"]["web"]).get("results", 0) or 0) > 0)
    citation_codes = ("citation_present", "citation_invalid", "freshness_warning", "search_not_attempted")
    citation_fail = sum(
        1 for r in rows if any(c in citation_codes for c in (r.get("quality_gate") or {}).get("final_failed", []))
    )
    v2 = [r for r in rows if (r.get("rollout") or {}).get("protocol_version") == 2]
    artifact_fallback = sum(1 for r in v2 if (r.get("segments") or {}).get("fallback", 0) > 0)
    truncated = sum(1 for r in rows if str(r.get("termination_cause")) == "output_limit")
    interrupted = sum(1 for r in rows if r.get("status") in {"interrupted", "cancelled"} or r.get("interrupted"))
    errors = status.get("error", 0)
    completed = sum(
        1
        for r in rows
        if r.get("status") == "final"
        and (
            str(r.get("termination_cause")) in {"natural_stop", "tool_call", "application_stop"}
            or (r.get("quality_gate") or {}).get("level") == "file-clarification"  # klarifikasi deterministik tanpa model
        )
    )
    return {
        "responses": total,
        "status": dict(status),
        "finish_reason": dict(finish),
        "models": dict(models),
        "fallback_rate_pct": _rate(fallback, total),
        "gate_blocked_rate_pct": _rate(blocked, total),
        "error_rate_pct": _rate(errors, total),
        "critical_proxy_pct": _rate(blocked + errors, total),
        "completeness_pct": _rate(completed, total),
        "truncation_rate_pct": _rate(truncated, total),
        "search_requests": len(web_rows),
        "search_success_pct": _rate(web_ok, len(web_rows)),
        "citation_failure_pct": _rate(citation_fail, total),
        "v2_responses": len(v2),
        "artifact_fallback_pct": _rate(artifact_fallback, len(v2)),
        "interruption_pct": _rate(interrupted, total),
    }


def group_by_cohort(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        buckets[cohort_of(row)].append(row)
    return {name: summarize(items) for name, items in sorted(buckets.items())}


def _worse(canary: Optional[float], legacy: Optional[float]) -> bool:
    return canary is not None and legacy is not None and canary > legacy + 1e-9


def evaluate_gate(cohorts: dict[str, dict[str, Any]], feedback: Optional[dict[str, dict[str, int]]] = None, days: float = 0) -> dict[str, Any]:
    """Gate canary Phase 12. Hasil per kriteria: PASS / FAIL / NOT_MEASURED / IN_PROGRESS."""

    canary = cohorts.get("canary")
    legacy = cohorts.get("legacy")
    results: dict[str, str] = {}
    if not canary:
        return {"decision": "NO_CANARY_DATA", "criteria": {"canary_data": "IN_PROGRESS"}, "notes": ["Belum ada permintaan kohort canary."]}
    volume_ok = canary["responses"] >= MIN_RESPONSES and days >= MIN_DAYS
    results["volume_and_duration"] = "PASS" if volume_ok else "IN_PROGRESS"
    results["critical_failure_zero"] = "PASS" if (canary["critical_proxy_pct"] or 0) == 0 else "FAIL"
    if legacy:
        for name, key in (
            ("citation_failure_not_higher", "citation_failure_pct"),
            ("artifact_fallback_not_higher", "artifact_fallback_pct"),
            ("interruption_not_higher", "interruption_pct"),
            ("error_not_higher", "error_rate_pct"),
        ):
            base = legacy.get(key)
            if key == "artifact_fallback_pct":
                base = base if base is not None else 0.0
            results[name] = "FAIL" if _worse(canary.get(key), base) else "PASS"
    else:
        for name in ("citation_failure_not_higher", "artifact_fallback_not_higher", "interruption_not_higher", "error_not_higher"):
            results[name] = "NOT_MEASURED"
    results["core_quality_delta"] = "NOT_MEASURED"  # butuh review sampel; tidak dapat diukur dari telemetry
    notes: list[str] = ["Kualitas inti (penurunan rata-rata > 0,10) wajib diukur lewat review sampel; telemetry tidak mengukurnya."]
    fb_c, fb_l = (feedback or {}).get("canary"), (feedback or {}).get("legacy")
    if fb_c and fb_l:
        n_c, n_l = fb_c["up"] + fb_c["down"], fb_l["up"] + fb_l["down"]
        if n_c >= MIN_FEEDBACK and n_l >= MIN_FEEDBACK:
            delta = 100.0 * fb_c["down"] / n_c - 100.0 * fb_l["down"] / n_l
            results["negative_feedback_delta"] = "FAIL" if delta > FEEDBACK_MAX_DELTA_PP else "PASS"
            notes.append(f"Selisih umpan balik negatif: {delta:+.2f} pp (batas +{FEEDBACK_MAX_DELTA_PP} pp).")
        else:
            results["negative_feedback_delta"] = "OBSERVATION_ONLY"
            notes.append(f"Sampel umpan balik kurang (<{MIN_FEEDBACK} per kohort): hanya observasi, bukan pengganti gate lain.")
    else:
        results["negative_feedback_delta"] = "NOT_MEASURED"
    if any(v == "FAIL" for v in results.values()):
        decision = "FAIL"
    elif any(v in {"NOT_MEASURED", "IN_PROGRESS"} for k, v in results.items() if k != "negative_feedback_delta"):
        decision = "HOLD_IN_CANARY"
    else:
        decision = "PASS"
    return {"decision": decision, "criteria": results, "notes": notes}


def render(cohorts: dict[str, dict[str, Any]], gate: dict[str, Any]) -> str:
    keys = [
        "responses", "critical_proxy_pct", "gate_blocked_rate_pct", "error_rate_pct", "completeness_pct", "truncation_rate_pct",
        "fallback_rate_pct", "search_requests", "search_success_pct", "citation_failure_pct", "v2_responses", "artifact_fallback_pct",
        "interruption_pct",
    ]
    names = list(cohorts)
    lines = ["# Laporan observability rollout (dari telemetry, tanpa konten sensitif)", "", "| Metrik | " + " | ".join(names) + " |", "|---|" + "---:|" * len(names)]
    for key in keys:
        lines.append(f"| {key} | " + " | ".join(str(cohorts[n].get(key)) for n in names) + " |")
    lines += ["", "## Model dan finish reason", ""]
    for name in names:
        lines.append(f"- {name}: models={cohorts[name]['models']} finish={cohorts[name]['finish_reason']} status={cohorts[name]['status']}")
    lines += ["", f"## Gate canary: **{gate['decision']}**", ""]
    for name, value in gate["criteria"].items():
        lines.append(f"- {name}: {value}")
    lines += [""] + [f"- {note}" for note in gate.get("notes", [])]
    return "\n".join(lines) + "\n"


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--log", action="append", type=Path, required=True)
    parser.add_argument("--feedback", type=Path)
    parser.add_argument("--days", type=float, default=0.0, help="lama kalender canary berjalan")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    lines: list[str] = []
    for path in args.log:
        lines += path.read_text(encoding="utf-8", errors="replace").splitlines()
    cohorts = group_by_cohort(parse_lines(lines))
    feedback = json.loads(args.feedback.read_text(encoding="utf-8")) if args.feedback else None
    gate = evaluate_gate(cohorts, feedback, args.days)
    text = render(cohorts, gate)
    if args.out:
        args.out.write_text(text, encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(text)
    return 0 if gate["decision"] in {"PASS", "HOLD_IN_CANARY", "NO_CANARY_DATA"} else 1


if __name__ == "__main__":
    raise SystemExit(main())
