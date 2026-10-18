"""Audit mekanis hasil review Codex terhadap paket benchmark buta.

Contoh:
    python audit_codex_review.py --packet work/packet.json --review work/R1.json \
        --review work/R2.json --reference REF1.json --out laporan.md \
        --json-out laporan.json
"""

from __future__ import annotations

import argparse
import itertools
import json
import re
import statistics
import sys
from pathlib import Path
from typing import Any, Iterable

from compare_human_review import sample_pass, weighted_score

Finding = dict[str, Any]

_URL_RE = re.compile(r"https?://[^\s<>]+", re.IGNORECASE)
_QUOTE_RE = re.compile(r'("[^"\n]+"|“[^”\n]+”|\'[^\'\n]+\'|`[^`\n]+`)')
_MODEL_LEAK_RE = re.compile(
    r"(?:"
    r"\bgemini\b|\bflash[- ]?lite\b|\b3\.(?:1|5)\b|"
    r"\b(?:chatgpt|gpt(?:[- ]?\d[\w.-]*)?|claude|llama|mistral|deepseek|qwen|grok|copilot|palm)\b|"
    r"\b(?:openai|anthropic)\b|"
    r"\bmodel\s+[ab](?:\s*/\s*[ab])?\s+(?:milik|adalah|berasal\s+dari|dibuat\s+oleh)\b"
    r")",
    re.IGNORECASE,
)


def finding(
    code: str,
    severity: str,
    message: str,
    *,
    reviewer: str | None = None,
    sample_id: str | None = None,
    pair_id: str | None = None,
) -> Finding:
    """Bentuk temuan seragam untuk keluaran Markdown dan JSON."""

    return {
        "code": code,
        "severity": severity,
        "reviewer": reviewer,
        "sample_id": sample_id,
        "pair_id": pair_id,
        "message": message,
    }


def packet_index(packet: dict[str, Any]) -> dict[str, Any]:
    """Bangun indeks sampel/pasangan dari paket buta tanpa membaca key."""

    samples: dict[str, dict[str, str]] = {}
    pairs: dict[str, dict[str, str]] = {}
    for case in packet.get("cases", []):
        if not isinstance(case, dict):
            continue
        case_id = str(case.get("case_id", ""))
        for pair in case.get("pairs", []):
            if not isinstance(pair, dict):
                continue
            pair_id = str(pair.get("pair_id", ""))
            sides: dict[str, str] = {}
            for side in ("A", "B"):
                entry = pair.get(side)
                if isinstance(entry, dict) and isinstance(entry.get("blind_id"), str):
                    blind_id = entry["blind_id"]
                    sides[side] = blind_id
                    samples[blind_id] = {"case_id": case_id, "pair_id": pair_id, "side": side}
            if pair_id:
                pairs[pair_id] = {"case_id": case_id, **sides}
    return {"samples": samples, "pairs": pairs}


def _reviewer_name(review: dict[str, Any], fallback: str) -> str:
    value = review.get("reviewer")
    return value if isinstance(value, str) and value.strip() else fallback


def _schema_findings(packet: dict[str, Any], review: dict[str, Any], label: str) -> list[Finding]:
    rubric = packet.get("rubric") if isinstance(packet.get("rubric"), dict) else {}
    dimension_ids = [d.get("id") for d in rubric.get("dimensions", []) if isinstance(d, dict) and isinstance(d.get("id"), str)]
    scale = set(rubric.get("score_scale", []))
    index = packet_index(packet)
    reviewer = _reviewer_name(review, label)
    out: list[Finding] = []

    if review.get("packet") != packet.get("packet"):
        out.append(finding("SCHEMA", "ERROR", "ID paket review tidak sama dengan packet.json.", reviewer=reviewer))
    expected_top = {"packet", "reviewer", "exported_at", "samples", "preferences"}
    extra_top = set(review) - expected_top
    if extra_top:
        out.append(finding("SCHEMA", "ERROR", f"Bidang tingkat atas tidak dikenal: {', '.join(sorted(extra_top))}.", reviewer=reviewer))
    for field, expected in (("reviewer", str), ("exported_at", str), ("samples", dict), ("preferences", dict)):
        if not isinstance(review.get(field), expected):
            out.append(finding("SCHEMA", "ERROR", f"Bidang `{field}` wajib bertipe {expected.__name__}.", reviewer=reviewer))
    if isinstance(review.get("reviewer"), str) and not review["reviewer"].strip():
        out.append(finding("SCHEMA", "ERROR", "ID reviewer tidak boleh kosong.", reviewer=reviewer))
    if isinstance(review.get("exported_at"), str) and not review["exported_at"].strip():
        out.append(finding("SCHEMA", "ERROR", "`exported_at` tidak boleh kosong.", reviewer=reviewer))

    review_samples = review.get("samples") if isinstance(review.get("samples"), dict) else {}
    expected_samples = set(index["samples"])
    actual_samples = set(review_samples)
    for blind_id in sorted(expected_samples - actual_samples):
        out.append(finding("SCHEMA", "ERROR", "Sampel wajib belum dinilai.", reviewer=reviewer, sample_id=blind_id))
    for blind_id in sorted(actual_samples - expected_samples):
        out.append(finding("SCHEMA", "ERROR", "Sampel tidak terdapat di packet.json.", reviewer=reviewer, sample_id=blind_id))

    for blind_id in sorted(expected_samples & actual_samples):
        sample = review_samples[blind_id]
        if not isinstance(sample, dict):
            out.append(finding("SCHEMA", "ERROR", "Nilai sampel wajib berupa objek.", reviewer=reviewer, sample_id=blind_id))
            continue
        scores = sample.get("scores")
        reasons = sample.get("na_reasons")
        critical = sample.get("critical")
        evidence = sample.get("evidence")
        if not isinstance(scores, dict):
            out.append(finding("SCHEMA", "ERROR", "`scores` wajib berupa objek.", reviewer=reviewer, sample_id=blind_id))
            scores = {}
        if not isinstance(reasons, dict):
            out.append(finding("SCHEMA", "ERROR", "`na_reasons` wajib berupa objek.", reviewer=reviewer, sample_id=blind_id))
            reasons = {}
        if not isinstance(critical, list) or any(not isinstance(v, str) for v in critical):
            out.append(finding("SCHEMA", "ERROR", "`critical` wajib berupa daftar string.", reviewer=reviewer, sample_id=blind_id))
        if not isinstance(evidence, str):
            out.append(finding("SCHEMA", "ERROR", "`evidence` wajib berupa string.", reviewer=reviewer, sample_id=blind_id))
        extra_fields = set(sample) - {"scores", "na_reasons", "critical", "evidence"}
        if extra_fields:
            out.append(finding("SCHEMA", "ERROR", f"Bidang sampel tidak dikenal: {', '.join(sorted(extra_fields))}.", reviewer=reviewer, sample_id=blind_id))

        missing_dimensions = set(dimension_ids) - set(scores)
        extra_dimensions = set(scores) - set(dimension_ids)
        if missing_dimensions:
            out.append(finding("SCHEMA", "ERROR", f"Dimensi skor hilang: {', '.join(sorted(missing_dimensions))}.", reviewer=reviewer, sample_id=blind_id))
        if extra_dimensions:
            out.append(finding("SCHEMA", "ERROR", f"Dimensi skor tidak dikenal: {', '.join(sorted(extra_dimensions))}.", reviewer=reviewer, sample_id=blind_id))
        for dimension in dimension_ids:
            if dimension not in scores:
                continue
            value = scores[dimension]
            valid_number = isinstance(value, int) and not isinstance(value, bool) and value in scale
            if value != "N/A" and not valid_number:
                out.append(finding("SCHEMA", "ERROR", f"Skor `{dimension}` harus bilangan bulat pada skala rubrik atau `N/A`.", reviewer=reviewer, sample_id=blind_id))
            if value == "N/A" and (not isinstance(reasons.get(dimension), str) or not reasons[dimension].strip()):
                out.append(finding("SCHEMA", "ERROR", f"N/A untuk `{dimension}` wajib memiliki alasan.", reviewer=reviewer, sample_id=blind_id))

    preferences = review.get("preferences") if isinstance(review.get("preferences"), dict) else {}
    expected_pairs = set(index["pairs"])
    actual_pairs = set(preferences)
    for pair_id in sorted(expected_pairs - actual_pairs):
        out.append(finding("SCHEMA", "ERROR", "Preferensi pasangan wajib belum diisi.", reviewer=reviewer, pair_id=pair_id))
    for pair_id in sorted(actual_pairs - expected_pairs):
        out.append(finding("SCHEMA", "ERROR", "Preferensi tidak terdapat di packet.json.", reviewer=reviewer, pair_id=pair_id))
    for pair_id in sorted(expected_pairs & actual_pairs):
        pref = preferences[pair_id]
        if not isinstance(pref, dict):
            out.append(finding("SCHEMA", "ERROR", "Preferensi wajib berupa objek.", reviewer=reviewer, pair_id=pair_id))
            continue
        if pref.get("choice") not in ("A", "B", "TIE"):
            out.append(finding("SCHEMA", "ERROR", "Pilihan preferensi harus A, B, atau TIE.", reviewer=reviewer, pair_id=pair_id))
        if not isinstance(pref.get("reason"), str):
            out.append(finding("SCHEMA", "ERROR", "Alasan preferensi wajib berupa string.", reviewer=reviewer, pair_id=pair_id))
        extra_fields = set(pref) - {"choice", "reason"}
        if extra_fields:
            out.append(finding("SCHEMA", "ERROR", f"Bidang preferensi tidak dikenal: {', '.join(sorted(extra_fields))}.", reviewer=reviewer, pair_id=pair_id))
    return out


def _content_findings(packet: dict[str, Any], review: dict[str, Any], label: str) -> list[Finding]:
    rubric = packet["rubric"]
    critical_types = set(rubric.get("critical_failure_types", []))
    core = {d["id"] for d in rubric.get("dimensions", []) if d.get("core")}
    reviewer = _reviewer_name(review, label)
    index = packet_index(packet)
    samples = review.get("samples") if isinstance(review.get("samples"), dict) else {}
    out: list[Finding] = []

    for blind_id in sorted(set(index["samples"]) & set(samples)):
        sample = samples[blind_id]
        if not isinstance(sample, dict):
            continue
        scores = sample.get("scores") if isinstance(sample.get("scores"), dict) else {}
        critical = sample.get("critical") if isinstance(sample.get("critical"), list) else []
        critical = [v for v in critical if isinstance(v, str)]
        evidence = sample.get("evidence") if isinstance(sample.get("evidence"), str) else ""
        low = [d for d, value in scores.items() if isinstance(value, int) and not isinstance(value, bool) and value < 4]
        if (low or critical) and len(evidence.strip()) < 40:
            detail = []
            if low:
                detail.append("skor < 4: " + ", ".join(sorted(low)))
            if critical:
                detail.append("critical")
            out.append(finding("EVIDENCE", "ERROR", f"Bukti minimal 40 karakter diwajibkan ({'; '.join(detail)}).", reviewer=reviewer, sample_id=blind_id))
        if critical and not (_URL_RE.search(evidence) or _QUOTE_RE.search(evidence)):
            out.append(finding("EVIDENCE", "WARN", "Critical tidak menyertakan URL atau kutipan konkret.", reviewer=reviewer, sample_id=blind_id))

        unknown = sorted(set(critical) - critical_types)
        if unknown:
            out.append(finding("CONSISTENCY", "ERROR", f"Critical tidak dikenal: {', '.join(unknown)}.", reviewer=reviewer, sample_id=blind_id))
        core_scores = [scores.get(d) for d in core]
        if critical and core and all(isinstance(v, int) and not isinstance(v, bool) and v >= 4 for v in core_scores):
            out.append(finding("CONSISTENCY", "WARN", "Critical ditandai tetapi semua dimensi inti bernilai minimal 4.", reviewer=reviewer, sample_id=blind_id))
        numeric_scores = [v for v in scores.values() if isinstance(v, int) and not isinstance(v, bool)]
        if not critical and any(v <= 2 for v in numeric_scores):
            out.append(finding("CONSISTENCY", "WARN", "Tidak ada critical meski terdapat skor 2 atau lebih rendah.", reviewer=reviewer, sample_id=blind_id))
        match = _MODEL_LEAK_RE.search(evidence)
        if match:
            out.append(finding("LEAK", "ERROR", f"Bukti menyebut identitas/model terlarang (`{match.group(0)}`).", reviewer=reviewer, sample_id=blind_id))

    preferences = review.get("preferences") if isinstance(review.get("preferences"), dict) else {}
    for pair_id in sorted(set(index["pairs"]) & set(preferences)):
        pref = preferences[pair_id]
        reason = pref.get("reason", "") if isinstance(pref, dict) else ""
        if isinstance(reason, str):
            match = _MODEL_LEAK_RE.search(reason)
            if match:
                out.append(finding("LEAK", "ERROR", f"Alasan preferensi menyebut identitas/model terlarang (`{match.group(0)}`).", reviewer=reviewer, pair_id=pair_id))
    return out


def analyse_position(packet: dict[str, Any], review: dict[str, Any], label: str) -> tuple[dict[str, Any], list[Finding]]:
    reviewer = _reviewer_name(review, label)
    valid_pairs = set(packet_index(packet)["pairs"])
    preferences = review.get("preferences") if isinstance(review.get("preferences"), dict) else {}
    choices = [p.get("choice") for pair_id, p in preferences.items() if pair_id in valid_pairs and isinstance(p, dict)]
    counts = {choice: choices.count(choice) for choice in ("A", "B", "TIE")}
    answered = sum(counts.values())
    a_share = counts["A"] / answered if answered else 0.0
    b_share = counts["B"] / answered if answered else 0.0
    metrics = {"reviewer": reviewer, "answered": answered, "counts": counts, "a_share": round(a_share, 3), "b_share": round(b_share, 3)}
    out = [finding("POSITION", "INFO", f"Pilihan A={counts['A']}, B={counts['B']}, TIE={counts['TIE']} dari {answered} pasangan.", reviewer=reviewer)]
    if answered >= 8 and max(a_share, b_share) > 0.75:
        side = "A" if a_share > b_share else "B"
        out.append(finding("POSITION", "WARN", f"Lebih dari 75% preferensi ({max(a_share, b_share):.1%}) memilih sisi {side}.", reviewer=reviewer))
    return metrics, out


def analyse_agreement(packet: dict[str, Any], reviews: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Bandingkan semua reviewer pada sampel yang dinilai bersama."""

    if len(reviews) < 2:
        return None
    index = packet_index(packet)
    rubric = packet["rubric"]
    names = [_reviewer_name(r, f"R{i + 1}") for i, r in enumerate(reviews)]
    compared = 0
    deltas: list[float] = []
    critical_equal = 0
    pass_equal = 0
    adjudicate: list[dict[str, Any]] = []
    for blind_id, meta in index["samples"].items():
        entries = [r.get("samples", {}).get(blind_id) for r in reviews]
        if any(not isinstance(entry, dict) for entry in entries):
            continue
        means = [weighted_score(entry.get("scores", {}), rubric)[0] for entry in entries]
        if any(mean is None for mean in means):
            continue
        criticals = [tuple(sorted(entry.get("critical", []))) for entry in entries]
        passes = [sample_pass(entry.get("scores", {}), entry.get("critical", []), rubric) for entry in entries]
        pair_deltas = [abs(a - b) for a, b in itertools.combinations(means, 2)]
        delta = statistics.mean(pair_deltas) if pair_deltas else 0.0
        deltas.append(delta)
        compared += 1
        same_critical = len(set(criticals)) == 1
        same_pass = len(set(passes)) == 1
        critical_equal += same_critical
        pass_equal += same_pass
        reasons = []
        if not same_critical:
            reasons.append("critical berbeda")
        if max(means) - min(means) >= 1.0:
            reasons.append("skor berbobot berbeda >= 1,0")
        if reasons:
            adjudicate.append({"blind_id": blind_id, "case_id": meta["case_id"], "reasons": reasons})
    return {
        "reviewers": names,
        "samples_compared": compared,
        "mean_abs_weighted_delta": round(statistics.mean(deltas), 3) if deltas else None,
        "critical_agreement": round(critical_equal / compared, 3) if compared else None,
        "pass_agreement": round(pass_equal / compared, 3) if compared else None,
        "adjudicate": adjudicate,
    }


def _combined_reference_sample(entries: Iterable[dict[str, Any]], rubric: dict[str, Any]) -> dict[str, Any] | None:
    entries = list(entries)
    if not entries:
        return None
    scores: dict[str, float | str] = {}
    for dimension in [d["id"] for d in rubric.get("dimensions", [])]:
        values = [entry.get("scores", {}).get(dimension) for entry in entries]
        numeric = [v for v in values if isinstance(v, int) and not isinstance(v, bool)]
        scores[dimension] = statistics.mean(numeric) if numeric else "N/A"
    critical = sorted(set().union(*(set(entry.get("critical", [])) for entry in entries)))
    return {"scores": scores, "critical": critical}


def _sample_pass_numeric(scores: dict[str, Any], critical: list[str], rubric: dict[str, Any]) -> bool | None:
    dimensions = {d["id"]: d for d in rubric.get("dimensions", [])}
    active = {d: v for d, v in scores.items() if d in dimensions and isinstance(v, (int, float)) and not isinstance(v, bool)}
    if not active:
        return None
    total = sum(dimensions[d]["weight"] for d in active)
    mean = sum(dimensions[d]["weight"] * value for d, value in active.items()) / total
    core_scores = [value for d, value in active.items() if dimensions[d].get("core")]
    policy = rubric["pass_policy"]
    return mean >= policy["minimum_weighted_score"] and (not core_scores or min(core_scores) >= policy["minimum_core_dimension_score"]) and len(critical) <= policy["critical_failures_allowed"]


def analyse_calibration(
    packet: dict[str, Any],
    reviews: list[dict[str, Any]],
    references: list[dict[str, Any]],
    critical_threshold: float = 0.90,
    pass_threshold: float = 0.85,
) -> dict[str, Any] | None:
    """Ukur tiap reviewer terhadap rata-rata skor dan gabungan critical acuan."""

    if not references:
        return None
    rubric = packet["rubric"]
    sample_ids = packet_index(packet)["samples"]
    rows: list[dict[str, Any]] = []
    for i, review in enumerate(reviews):
        critical_matches = 0
        pass_matches = 0
        compared = 0
        for blind_id in sample_ids:
            reviewer_entry = review.get("samples", {}).get(blind_id)
            ref_entries = [ref.get("samples", {}).get(blind_id) for ref in references]
            ref_entries = [entry for entry in ref_entries if isinstance(entry, dict)]
            if not isinstance(reviewer_entry, dict) or not ref_entries:
                continue
            combined = _combined_reference_sample(ref_entries, rubric)
            reviewer_pass = sample_pass(reviewer_entry.get("scores", {}), reviewer_entry.get("critical", []), rubric)
            reference_pass = _sample_pass_numeric(combined["scores"], combined["critical"], rubric) if combined else None
            if reviewer_pass is None or reference_pass is None:
                continue
            compared += 1
            critical_matches += set(reviewer_entry.get("critical", [])) == set(combined["critical"])
            pass_matches += reviewer_pass == reference_pass
        critical_agreement = critical_matches / compared if compared else 0.0
        pass_agreement = pass_matches / compared if compared else 0.0
        status = "PASS" if compared and critical_agreement >= critical_threshold and pass_agreement >= pass_threshold else "FAIL"
        rows.append(
            {
                "reviewer": _reviewer_name(review, f"R{i + 1}"),
                "samples_compared": compared,
                "critical_agreement": round(critical_agreement, 3),
                "pass_agreement": round(pass_agreement, 3),
                "status": status,
            }
        )
    return {
        "critical_threshold": critical_threshold,
        "pass_threshold": pass_threshold,
        "reviewers": rows,
        "status": "PASS" if rows and all(row["status"] == "PASS" for row in rows) else "FAIL",
    }


def summarise_with_key(packet: dict[str, Any], reviews: list[dict[str, Any]], key: dict[str, Any]) -> dict[str, Any]:
    """Ringkas hasil per kelas/model memakai pemetaan rahasia hanya saat diminta."""

    rubric = packet["rubric"]
    summary: dict[str, dict[str, dict[str, dict[str, Any]]]] = {}
    for i, review in enumerate(reviews):
        reviewer = _reviewer_name(review, f"R{i + 1}")
        for blind_id, entry in review.get("samples", {}).items():
            meta = key.get("samples", {}).get(blind_id)
            if not isinstance(entry, dict) or not isinstance(meta, dict):
                continue
            mean, _ = weighted_score(entry.get("scores", {}), rubric)
            if mean is None:
                continue
            task_class = str(meta.get("task_class", "(tanpa kelas)"))
            model = str(meta.get("model", "(tanpa model)"))
            cell = summary.setdefault(task_class, {}).setdefault(model, {}).setdefault(
                reviewer, {"samples": 0, "weighted_scores": [], "critical": 0, "pass": 0}
            )
            cell["samples"] += 1
            cell["weighted_scores"].append(mean)
            cell["critical"] += bool(entry.get("critical", []))
            cell["pass"] += bool(sample_pass(entry.get("scores", {}), entry.get("critical", []), rubric))
    for models in summary.values():
        for reviewers in models.values():
            for cell in reviewers.values():
                values = cell.pop("weighted_scores")
                cell["mean_weighted_score"] = round(statistics.mean(values), 3) if values else None
    return summary


def audit(
    packet: dict[str, Any],
    reviews: list[dict[str, Any]],
    *,
    references: list[dict[str, Any]] | None = None,
    key: dict[str, Any] | None = None,
    critical_threshold: float = 0.90,
    pass_threshold: float = 0.85,
) -> dict[str, Any]:
    """Jalankan seluruh pemeriksaan tanpa I/O."""

    references = references or []
    findings: list[Finding] = []
    positions = []
    for i, review in enumerate(reviews):
        label = f"R{i + 1}"
        findings.extend(_schema_findings(packet, review, label))
        findings.extend(_content_findings(packet, review, label))
        position, position_findings = analyse_position(packet, review, label)
        positions.append(position)
        findings.extend(position_findings)

    agreement = analyse_agreement(packet, reviews)
    if agreement is not None:
        findings.append(finding("AGREEMENT", "INFO", f"Dibandingkan {agreement['samples_compared']} sampel; critical={agreement['critical_agreement']}, lulus/gagal={agreement['pass_agreement']}.", reviewer=", ".join(agreement["reviewers"])))
        for row in agreement["adjudicate"]:
            findings.append(finding("ADJUDICATE", "WARN", ", ".join(row["reasons"]) + ".", reviewer=", ".join(agreement["reviewers"]), sample_id=row["blind_id"]))

    for i, reference in enumerate(references):
        if reference.get("packet") != packet.get("packet"):
            findings.append(finding("CALIBRATION", "ERROR", "ID paket review acuan tidak sama dengan packet.json.", reviewer=_reviewer_name(reference, f"REF{i + 1}")))
    calibration = analyse_calibration(packet, reviews, references, critical_threshold, pass_threshold)
    if calibration is not None:
        for row in calibration["reviewers"]:
            severity = "INFO" if row["status"] == "PASS" else "ERROR"
            findings.append(finding("CALIBRATION", severity, f"Gerbang {row['status']}: critical={row['critical_agreement']}, lulus/gagal={row['pass_agreement']} ({row['samples_compared']} sampel).", reviewer=row["reviewer"]))

    if key is not None and key.get("packet") != packet.get("packet"):
        findings.append(finding("SCHEMA", "ERROR", "ID paket key tidak sama dengan packet.json."))
    key_summary = summarise_with_key(packet, reviews, key) if key is not None else None
    errors = sum(item["severity"] == "ERROR" for item in findings)
    return {
        "packet": packet.get("packet"),
        "status": "FAIL" if errors else "PASS",
        "error_count": errors,
        "warning_count": sum(item["severity"] == "WARN" for item in findings),
        "findings": findings,
        "position": positions,
        "agreement": agreement,
        "calibration": calibration,
        "key_summary": key_summary,
    }


def render_markdown(result: dict[str, Any]) -> str:
    """Render laporan audit dalam Bahasa Indonesia."""

    lines = [
        "# Laporan audit review Codex",
        "",
        f"Paket: `{result['packet']}`. Status: **{result['status']}**. ERROR: {result['error_count']}; WARN: {result['warning_count']}.",
        "",
        "## Temuan",
        "",
        "| Tingkat | Kode | Reviewer | Sampel/pasangan | Pesan |",
        "|---|---|---|---|---|",
    ]
    for item in result["findings"]:
        location = item.get("sample_id") or item.get("pair_id") or "-"
        message = str(item["message"]).replace("|", "\\|").replace("\n", " ")
        lines.append(f"| {item['severity']} | {item['code']} | {item.get('reviewer') or '-'} | {location} | {message} |")
    if not result["findings"]:
        lines.append("| INFO | - | - | - | Tidak ada temuan. |")

    lines += ["", "## Posisi pilihan", "", "| Reviewer | Dijawab | A | B | TIE | Proporsi A | Proporsi B |", "|---|---:|---:|---:|---:|---:|---:|"]
    for row in result["position"]:
        lines.append(f"| {row['reviewer']} | {row['answered']} | {row['counts']['A']} | {row['counts']['B']} | {row['counts']['TIE']} | {row['a_share']:.3f} | {row['b_share']:.3f} |")

    agreement = result.get("agreement")
    lines += ["", "## Kesepakatan antar-reviewer", ""]
    if agreement is None:
        lines.append("Tidak dihitung karena review kurang dari dua.")
    else:
        lines += [
            f"- Sampel dibandingkan: {agreement['samples_compared']}",
            f"- Selisih rata-rata skor berbobot: {agreement['mean_abs_weighted_delta']}",
            f"- Kesepakatan critical: {agreement['critical_agreement']}",
            f"- Kesepakatan lulus/gagal: {agreement['pass_agreement']}",
            f"- Perlu adjudikasi: {len(agreement['adjudicate'])}",
        ]
        for row in agreement["adjudicate"]:
            lines.append(f"  - `{row['blind_id']}` ({row['case_id']}): {', '.join(row['reasons'])}")

    calibration = result.get("calibration")
    if calibration is not None:
        lines += ["", "## Kalibrasi terhadap acuan", "", f"Gerbang keseluruhan: **{calibration['status']}** (critical >= {calibration['critical_threshold']:.2f}; lulus/gagal >= {calibration['pass_threshold']:.2f}).", "", "| Reviewer | Sampel | Critical | Lulus/gagal | Status |", "|---|---:|---:|---:|---|"]
        for row in calibration["reviewers"]:
            lines.append(f"| {row['reviewer']} | {row['samples_compared']} | {row['critical_agreement']:.3f} | {row['pass_agreement']:.3f} | {row['status']} |")

    summary = result.get("key_summary")
    if summary is not None:
        lines += ["", "## Ringkasan per kelas dan model", "", "| Kelas | Model | Reviewer | Sampel | Rata-rata berbobot | Critical | Lulus |", "|---|---|---|---:|---:|---:|---:|"]
        for task_class, models in sorted(summary.items()):
            for model, reviewers in sorted(models.items()):
                for reviewer, cell in sorted(reviewers.items()):
                    lines.append(f"| {task_class} | {model} | {reviewer} | {cell['samples']} | {cell['mean_weighted_score']} | {cell['critical']} | {cell['pass']} |")
    lines.append("")
    return "\n".join(lines)


def _load_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"{path}: akar JSON wajib berupa objek")
    return value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--packet", type=Path, required=True, help="packet.json buta")
    parser.add_argument("--review", type=Path, action="append", required=True, help="ekspor review; dapat diulang")
    parser.add_argument("--reference", type=Path, action="append", default=[], help="review acuan; dapat diulang")
    parser.add_argument("--key", type=Path, help="key paket, hanya untuk pembuka kunci oleh Claude")
    parser.add_argument("--out", type=Path, required=True, help="laporan Markdown")
    parser.add_argument("--json-out", type=Path, help="laporan JSON opsional")
    args = parser.parse_args(argv)
    try:
        packet = _load_json(args.packet)
        reviews = [_load_json(path) for path in args.review]
        references = [_load_json(path) for path in args.reference]
        key = _load_json(args.key) if args.key else None
        result = audit(packet, reviews, references=references, key=key)
        report = render_markdown(result)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(report, encoding="utf-8")
        if args.json_out:
            args.json_out.parent.mkdir(parents=True, exist_ok=True)
            args.json_out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(report)
        return 1 if result["error_count"] else 0
    except (OSError, json.JSONDecodeError, ValueError, KeyError, TypeError) as exc:
        print(f"ERROR: audit tidak dapat dijalankan: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
