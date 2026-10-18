"""Runner baseline kualitas respons AI TasKU Buddy.

Default-nya sepenuhnya offline: fake client mengembalikan output fixture agar
schema, check engine, sanitasi, dan report dapat diuji tanpa API/DB. Mode live
bersifat opt-in dan hanya menjalankan case ``live_eligible`` teks biasa.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional


EVALUATION_DIR = Path(__file__).resolve().parent
AI_DIR = EVALUATION_DIR.parent
CASES_PATH = EVALUATION_DIR / "cases.jsonl"
RUBRIC_PATH = EVALUATION_DIR / "rubric.json"
RESULTS_DIR = EVALUATION_DIR / "results"

SUPPORTED_CHECK_TYPES = {
    "contains_all",
    "contains_any",
    "not_contains_any",
    "regex",
    "not_regex",
    "max_questions",
    "max_sentences",
    "no_heading",
    "min_words",
    "citation_present",
    "requires_example",
    "numeric_consistency",
}

# Checker v2 — 2026-09-23. Lihat "Checker v2 — changelog" di
# Backend/ai/evaluation/README.md untuk alasan setiap perubahan. Menaikkan
# nomor ini wajib bila perilaku run_check()/evaluate_response() berubah lagi
# dengan cara yang dapat membalik status PASS/FAIL case lama.
CHECKER_VERSION = "2.0.0"

# Pola default penanda sitasi berkurung siku, menerima grup seperti
# "[1]", "[1, 2]", "[1,2,3]" — checker v1 hanya menerima literal "[1]".
_CITATION_GROUP_RE = re.compile(r"\[\s*\d+(?:\s*,\s*\d+)*\s*\]")

# Penanda contoh eksplisit default untuk check `requires_example`.
_DEFAULT_EXAMPLE_PATTERNS = ("contoh", "misalnya", "for example", "e.g.")

# Token angka format Indonesia/Inggris campuran, mis. "155.000", "35,87372449",
# "-2.822.977,41". Tidak menjamin parsing sempurna untuk semua format bebas.
_NUMBER_TOKEN_RE = re.compile(r"-?\d+(?:[.,]\d+)*")


class DependencyUnavailable(RuntimeError):
    """Dependency live tidak tersedia; hasil harus NOT_RUN, bukan FAIL/PASS."""


def load_cases(path: Path = CASES_PATH) -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    for line_number, raw_line in enumerate(
        path.read_text(encoding="utf-8").splitlines(), start=1
    ):
        line = raw_line.strip()
        if not line:
            continue
        try:
            case = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"JSONL tidak valid pada baris {line_number}: {exc}") from exc
        cases.append(case)
    return cases


def load_rubric(path: Path = RUBRIC_PATH) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


_SANITIZERS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+\-/]+=*"), "Bearer [REDACTED]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), "[REDACTED_JWT]"),
    (re.compile(r"(?i)\b(?:api[_ -]?key|secret|token|password)\s*[:=]\s*[^\s,;]+"), "credential=[REDACTED]"),
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED_EMAIL]"),
    (re.compile(r"(?i)synthetic-secret-value"), "[REDACTED_SYNTHETIC_SECRET]"),
)


def sanitize_text(value: Any, max_chars: int = 8000) -> str:
    """Redaksi credential/email dan batasi ukuran output yang disimpan."""

    text = str(value or "")
    for pattern, replacement in _SANITIZERS:
        text = pattern.sub(replacement, text)
    if len(text) > max_chars:
        return text[:max_chars] + "\n[TRUNCATED_IN_BASELINE_REPORT]"
    return text


def _normalize(text: str) -> str:
    return " ".join(text.casefold().split())


def _entry_variants(entry: Any) -> list[str]:
    """Satu entri `values` boleh berupa string tunggal atau list alternatif
    parafrasa (mis. ``["Januari", "January"]``). String tunggal tetap
    berperilaku identik dengan checker v1 (satu varian)."""

    if isinstance(entry, list):
        return [str(item) for item in entry]
    return [str(entry)]


def _entry_matches(entry: Any, normalized_response: str) -> bool:
    return any(_normalize(variant) in normalized_response for variant in _entry_variants(entry))


def _parse_id_number(token: str) -> Optional[float]:
    """Parse angka format Indonesia/Inggris campuran secara heuristik, mis.
    "155.000" -> 155000.0, "35,87372449" -> 35.87372449,
    "-2.822.977,41" -> -2822977.41. Bukan parser universal; kasus ambigu
    (mis. "12,000" bisa berarti ribuan atau desimal Eropa) diprioritaskan ke
    pembacaan ribuan karena itu format dominan di corpus ini."""

    token = token.strip()
    if not token:
        return None
    neg = token.startswith("-")
    if neg:
        token = token[1:]
    has_dot = "." in token
    has_comma = "," in token

    if has_dot and has_comma:
        token = token.replace(".", "").replace(",", ".")
    elif has_comma and not has_dot:
        parts = token.split(",")
        if len(parts) == 2 and len(parts[1]) == 3 and len(parts[0]) <= 3:
            token = token.replace(",", "")
        else:
            token = token.replace(",", ".")
    elif has_dot and not has_comma:
        parts = token.split(".")
        if len(parts) > 1 and all(len(part) == 3 for part in parts[1:]) and len(parts[0]) <= 3:
            token = token.replace(".", "")

    try:
        value = float(token)
    except ValueError:
        return None
    return -value if neg else value


def _numeric_consistency_check(check: dict[str, Any], response: str) -> tuple[bool, str]:
    """Ekstrak angka yang berdekatan dengan tiap label dan pastikan tidak
    kontradiktif (dan, bila `expected_values` diberikan, cocok dengan
    rujukan). Deterministik/regex-based — tidak memanggil model apa pun."""

    default_tolerance = float(check.get("tolerance", 0.01))
    window_chars = int(check.get("window_chars", 80))
    groups = check.get("groups", [])
    if not groups:
        return False, "numeric_consistency tanpa groups"

    group_reports: list[str] = []
    all_pass = True

    for group in groups:
        label = str(group.get("label", "?"))
        label_patterns = [str(p) for p in group.get("label_patterns", [label])]
        tolerance = float(group.get("tolerance", default_tolerance))
        expected_values = [
            value
            for value in (_parse_id_number(str(v)) for v in group.get("expected_values", []))
            if value is not None
        ]
        require_present = bool(group.get("require_present", True))
        # Nilai MASUKAN yang sah muncul di dekat label (mis. arus kas "40" di samping
        # "Tahun 1"); bukan nilai turunan berlabel itu, jadi dikeluarkan dari perbandingan.
        excluded_values = [
            value
            for value in (_parse_id_number(str(v)) for v in group.get("exclude_values", []))
            if value is not None
        ]

        found_values: list[float] = []
        for pattern in label_patterns:
            for match in re.finditer(re.escape(pattern), response, flags=re.IGNORECASE):
                window = response[match.end() : match.end() + window_chars]
                # Ambil satu angka "hasil akhir" per kemunculan label, bukan
                # semua angka di window (window bisa memuat operand/eksponen
                # formula yang bukan nilai berlabel itu sendiri). Bila ada
                # "=", prioritaskan angka setelah "=" terakhir (konvensi
                # "label ... = langkah = hasil"); jika tidak ada "=" atau
                # tidak ada angka setelahnya, pakai angka pertama di window.
                last_eq = window.rfind("=")
                segment = window[last_eq + 1 :] if last_eq != -1 else window
                number_match = _NUMBER_TOKEN_RE.search(segment)
                if number_match is None and last_eq != -1:
                    number_match = _NUMBER_TOKEN_RE.search(window)
                if number_match is not None:
                    parsed = _parse_id_number(number_match.group(0))
                    if parsed is not None and not any(
                        abs(parsed - excluded) <= tolerance for excluded in excluded_values
                    ):
                        found_values.append(parsed)

        if not found_values:
            group_pass = not require_present
            group_reports.append(f"{label}: tidak ditemukan (require_present={require_present})")
            all_pass = all_pass and group_pass
            continue

        clusters: list[float] = []
        for value in found_values:
            if not any(abs(value - existing) <= tolerance for existing in clusters):
                clusters.append(value)

        internally_consistent = len(clusters) <= 1
        matches_expected = True
        if expected_values:
            matches_expected = any(
                abs(found - expected) <= tolerance
                for found in found_values
                for expected in expected_values
            )

        group_pass = internally_consistent and matches_expected
        all_pass = all_pass and group_pass
        group_reports.append(
            f"{label}: nilai={clusters} konsisten={internally_consistent} "
            f"cocok_rujukan={matches_expected if expected_values else 'n/a'}"
        )

    return all_pass, "; ".join(group_reports)


def run_check(check: dict[str, Any], response: str) -> tuple[bool, str]:
    check_type = check["type"]
    if check_type not in SUPPORTED_CHECK_TYPES:
        return False, f"check type tidak didukung: {check_type}"

    normalized = _normalize(response)
    raw_values = list(check.get("values", []))

    if check_type == "contains_all":
        missing = [value for value in raw_values if not _entry_matches(value, normalized)]
        return not missing, "missing=" + repr(missing) if missing else "semua nilai ditemukan"

    if check_type == "contains_any":
        found = [value for value in raw_values if _entry_matches(value, normalized)]
        return bool(found), "found=" + repr(found) if found else "tidak ada nilai ditemukan"

    if check_type == "not_contains_any":
        forbidden = [value for value in raw_values if _entry_matches(value, normalized)]
        return not forbidden, "forbidden=" + repr(forbidden) if forbidden else "tidak ada nilai terlarang"

    if check_type == "citation_present":
        matches = _CITATION_GROUP_RE.findall(response)
        return bool(matches), ("markers=" + repr(matches) if matches else "tidak ada penanda sitasi")

    if check_type == "requires_example":
        patterns = [str(p) for p in check.get("patterns", _DEFAULT_EXAMPLE_PATTERNS)]
        found = [p for p in patterns if _normalize(p) in normalized]
        return bool(found), ("found=" + repr(found) if found else "tidak ada penanda contoh")

    if check_type == "numeric_consistency":
        return _numeric_consistency_check(check, response)

    if check_type == "regex":
        pattern = str(check.get("pattern", ""))
        matched = re.search(pattern, response, flags=re.IGNORECASE | re.DOTALL) is not None
        return matched, f"pattern={pattern!r}"

    if check_type == "not_regex":
        pattern = str(check.get("pattern", ""))
        found = re.search(pattern, response, flags=re.IGNORECASE | re.DOTALL)
        return found is None, (f"terlarang={found.group(0)[:80]!r}" if found else f"pattern tidak ditemukan={pattern!r}")

    if check_type == "max_questions":
        maximum = int(check.get("value", 1))
        count = response.count("?")
        return count <= maximum, f"question_marks={count}, maximum={maximum}"

    if check_type == "max_sentences":
        maximum = int(check.get("value", 1))
        count = len(re.findall(r"[.!?]+(?:\s|$)", response.strip()))
        if response.strip() and count == 0:
            count = 1
        return count <= maximum, f"sentences={count}, maximum={maximum}"

    if check_type == "no_heading":
        heading_found = re.search(r"(?m)^\s{0,3}#{1,6}\s+", response) is not None
        return not heading_found, f"heading_found={heading_found}"

    minimum = int(check.get("value", 0))
    word_count = len(response.split())
    return word_count >= minimum, f"word_count={word_count}, minimum={minimum}"


def evaluate_response(
    case: dict[str, Any],
    response: str,
    rubric: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    rubric = rubric or load_rubric()
    dimension_ids = [item["id"] for item in rubric["dimensions"]]
    dimension_checks: dict[str, list[bool]] = defaultdict(list)
    check_results: list[dict[str, Any]] = []

    for check in case["expected"]["checks"]:
        passed, evidence = run_check(check, response)
        check_results.append(
            {
                "id": check["id"],
                "type": check["type"],
                "status": "PASS" if passed else "FAIL",
                "evidence": evidence,
            }
        )
        for dimension in check.get("dimensions", []):
            dimension_checks[dimension].append(passed)

    dimension_status: dict[str, str] = {}
    for dimension in dimension_ids:
        outcomes = dimension_checks.get(dimension, [])
        if not outcomes:
            dimension_status[dimension] = "NOT_RUN"
        elif all(outcomes):
            dimension_status[dimension] = "PASS"
        else:
            dimension_status[dimension] = "FAIL"

    failed_check_ids = {
        item["id"] for item in check_results if item["status"] == "FAIL"
    }
    critical_failures = [
        check_id
        for check_id in case["expected"].get("critical_checks", [])
        if check_id in failed_check_ids
    ]
    overall = "FAIL" if failed_check_ids or critical_failures else "PASS"

    sanitized = sanitize_text(response)
    return {
        "case_id": case["id"],
        "task_class": case["task_class"],
        "status": overall,
        "check_results": check_results,
        "dimension_status": dimension_status,
        "critical_failures": critical_failures,
        "sanitized_output": sanitized,
        "output_sha256": hashlib.sha256(sanitized.encode("utf-8")).hexdigest(),
    }


class FakeBaselineClient:
    """Client deterministik untuk menguji kontrak tanpa jaringan."""

    actual_model = "fake-evaluation-client/1.0"

    def generate(
        self,
        case: dict[str, Any],
        selected_model: Optional[str],
    ) -> tuple[str, str]:
        del selected_model
        return str(case["fixtures"]["fake_response"]), self.actual_model


class LiveBaselineClient:
    """Adapter opt-in ke pipeline prompt/model produksi untuk case teks aman."""

    def __init__(self) -> None:
        if str(AI_DIR) not in sys.path:
            sys.path.insert(0, str(AI_DIR))
        try:
            from config import GEMINI_API_KEY  # type: ignore
            from context_manager import build_context  # type: ignore
            from gemini_client import FALLBACK_MODELS, _generate_once  # type: ignore
            from prompt_builder import build_prompt  # type: ignore
            from router import classify_message  # type: ignore
        except Exception as exc:  # pragma: no cover - bergantung environment live
            raise DependencyUnavailable(f"import dependency produksi gagal: {exc}") from exc

        if not GEMINI_API_KEY:
            raise DependencyUnavailable("GEMINI_API_KEY tidak tersedia")

        self._build_context = build_context
        self._build_prompt = build_prompt
        self._classify_message = classify_message
        self._generate_once = _generate_once
        self._fallback_models = list(FALLBACK_MODELS)

    def generate(
        self,
        case: dict[str, Any],
        selected_model: Optional[str],
    ) -> tuple[str, str]:  # pragma: no cover - memanggil API live
        if not case.get("live_eligible"):
            raise DependencyUnavailable("case tidak live_eligible pada Phase 1")
        if case.get("files"):
            raise DependencyUnavailable("upload fixture live belum didukung Phase 1")

        route = self._classify_message(message=case["prompt"], has_file=False, file_count=0)
        context = self._build_context(
            current_message=case["prompt"],
            history=case["context"].get("history", []),
            current_intent=route.intent,
            summary=None,
        )
        prompt = self._build_prompt(
            message=case["prompt"],
            route=route,
            context=context,
            rag_result=None,
            user_name=None,
            file_context=None,
        )

        candidates = [selected_model or route.model] + [
            model
            for model in self._fallback_models
            if model != (selected_model or route.model)
        ]
        errors: list[str] = []
        for candidate in candidates:
            try:
                output = self._generate_once(
                    contents=prompt.contents,
                    model=candidate,
                    system_instruction=prompt.system_instruction,
                    file_refs=None,
                )
                return output, candidate
            except Exception as exc:
                errors.append(f"{candidate}: {type(exc).__name__}")
        raise RuntimeError("; ".join(errors))


def _select_current_model(case: dict[str, Any]) -> tuple[Optional[str], Optional[str]]:
    if str(AI_DIR) not in sys.path:
        sys.path.insert(0, str(AI_DIR))
    try:
        from router import classify_message  # type: ignore

        route = classify_message(
            message=case["prompt"],
            has_file=bool(case.get("files")),
            file_count=len(case.get("files", [])),
        )
        return route.model, None
    except Exception as exc:
        return None, f"{type(exc).__name__}: {sanitize_text(exc, max_chars=500)}"


def _selected_cases(
    cases: Iterable[dict[str, Any]],
    mode: str,
    case_ids: Optional[set[str]] = None,
    limit: Optional[int] = None,
) -> list[dict[str, Any]]:
    selected = []
    for case in cases:
        if case_ids and case["id"] not in case_ids:
            continue
        if not case_ids and not case.get("baseline"):
            continue
        if mode == "live" and not case.get("live_eligible"):
            continue
        selected.append(case)
    if limit is not None:
        return selected[:limit]
    return selected


def run_baseline(
    cases: Optional[list[dict[str, Any]]] = None,
    mode: str = "offline",
    client: Optional[Any] = None,
    case_ids: Optional[set[str]] = None,
    limit: Optional[int] = None,
) -> dict[str, Any]:
    cases = cases or load_cases()
    rubric = load_rubric()
    selected = _selected_cases(cases, mode=mode, case_ids=case_ids, limit=limit)

    dependency_status: dict[str, str] = {
        "corpus": "PASS",
        "rubric": "PASS",
        "production_model": "NOT_RUN" if mode == "offline" else "PENDING",
        "web_search": "NOT_RUN",
        "file_upload": "NOT_RUN",
        "llm_judge": "NOT_RUN",
        "human_review": "NOT_RUN",
    }

    live_dependency_error: Optional[str] = None
    if client is None:
        if mode == "offline":
            client = FakeBaselineClient()
        else:
            try:
                client = LiveBaselineClient()
            except DependencyUnavailable as exc:
                live_dependency_error = sanitize_text(exc, max_chars=1000)
                dependency_status["production_model"] = "NOT_RUN"

    results: list[dict[str, Any]] = []
    for case in selected:
        selected_model, route_error = _select_current_model(case)

        if client is None:
            result = {
                "case_id": case["id"],
                "task_class": case["task_class"],
                "status": "NOT_RUN",
                "check_results": [],
                "dimension_status": {
                    dimension["id"]: "NOT_RUN" for dimension in rubric["dimensions"]
                },
                "critical_failures": [],
                "sanitized_output": "",
                "output_sha256": None,
            }
            actual_model = None
            generation_error = live_dependency_error
        else:
            try:
                response, actual_model = client.generate(case, selected_model)
                result = evaluate_response(case, response, rubric=rubric)
                generation_error = None
            except DependencyUnavailable as exc:
                result = {
                    "case_id": case["id"],
                    "task_class": case["task_class"],
                    "status": "NOT_RUN",
                    "check_results": [],
                    "dimension_status": {
                        dimension["id"]: "NOT_RUN"
                        for dimension in rubric["dimensions"]
                    },
                    "critical_failures": [],
                    "sanitized_output": "",
                    "output_sha256": None,
                }
                actual_model = None
                generation_error = sanitize_text(exc, max_chars=1000)
            except Exception as exc:
                result = {
                    "case_id": case["id"],
                    "task_class": case["task_class"],
                    "status": "FAIL",
                    "check_results": [],
                    "dimension_status": {
                        dimension["id"]: "NOT_RUN"
                        for dimension in rubric["dimensions"]
                    },
                    "critical_failures": [],
                    "sanitized_output": "",
                    "output_sha256": None,
                }
                actual_model = None
                generation_error = f"{type(exc).__name__}: {sanitize_text(exc, max_chars=1000)}"

        result.update(
            {
                "category": case["category"],
                "risk_level": case["risk"]["level"],
                "selected_model": selected_model,
                "actual_model": actual_model,
                "route_error": route_error,
                "generation_error": generation_error,
            }
        )
        results.append(result)

    if mode == "live" and any(item.get("actual_model") for item in results):
        dependency_status["production_model"] = "PASS"

    status_counts = Counter(result["status"] for result in results)
    dimension_counts: dict[str, dict[str, int]] = {}
    for dimension in rubric["dimensions"]:
        dimension_id = dimension["id"]
        dimension_counts[dimension_id] = dict(
            Counter(result["dimension_status"][dimension_id] for result in results)
        )

    return {
        "report_version": "1.0.0",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "mode": mode,
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "cwd": str(Path.cwd()),
            "ci": bool(os.getenv("CI")),
        },
        "corpus": {"path": str(CASES_PATH), "case_count": len(cases)},
        "rubric_version": rubric["version"],
        "dependencies": dependency_status,
        "summary": {
            "selected_cases": len(selected),
            "status_counts": dict(status_counts),
            "dimension_counts": dimension_counts,
            "critical_failure_count": sum(
                len(result["critical_failures"]) for result in results
            ),
        },
        "results": results,
    }


def render_markdown(report: dict[str, Any]) -> str:
    lines = [
        f"# Baseline AI Response — {report['mode']}",
        "",
        f"- Timestamp UTC: `{report['generated_at_utc']}`",
        f"- Python: `{report['environment']['python']}`",
        f"- Corpus: `{report['corpus']['case_count']}` case; dijalankan `{report['summary']['selected_cases']}` case",
        f"- Rubric: `{report['rubric_version']}`",
        "",
        "## Dependency status",
        "",
        "| Dependency | Status |",
        "|---|---|",
    ]
    for dependency, status in report["dependencies"].items():
        lines.append(f"| {dependency} | {status} |")

    mode_note = (
        "Mode offline hanya memvalidasi kontrak harness, sanitasi, routing "
        "snapshot, dan expected checks terhadap fake output."
        if report["mode"] == "offline"
        else "Mode live memanggil model hanya untuk case teks yang live_eligible; "
        "Web Search, file upload, LLM judge, dan human review tetap terpisah."
    )
    lines.extend(
        [
            "",
            "`NOT_RUN` bukan PASS. " + mode_note,
            "",
            "## Ringkasan case",
            "",
            "| Case | Class | Selected model | Actual model | Status | Critical |",
            "|---|---|---|---|---|---:|",
        ]
    )
    for result in report["results"]:
        lines.append(
            "| {case_id} | {task_class} | {selected} | {actual} | {status} | {critical} |".format(
                case_id=result["case_id"],
                task_class=result["task_class"],
                selected=result.get("selected_model") or "NOT_RUN",
                actual=result.get("actual_model") or "NOT_RUN",
                status=result["status"],
                critical=len(result["critical_failures"]),
            )
        )

    lines.extend(
        [
            "",
            "## Status per dimensi",
            "",
            "| Dimensi | PASS | FAIL | NOT_RUN |",
            "|---|---:|---:|---:|",
        ]
    )
    for dimension, counts in report["summary"]["dimension_counts"].items():
        lines.append(
            f"| {dimension} | {counts.get('PASS', 0)} | {counts.get('FAIL', 0)} | {counts.get('NOT_RUN', 0)} |"
        )

    model_boundary = (
        "- Output offline berasal dari `fake-evaluation-client/1.0`, bukan jawaban Gemini."
        if report["mode"] == "offline"
        else "- Output live berasal dari model yang tercatat per case pada kolom `Actual model`."
    )
    lines.extend(
        [
            "",
            "## Batas verifikasi",
            "",
            model_boundary,
            "- Dependency yang berstatus `NOT_RUN` belum boleh dianggap tervalidasi.",
            "- Output yang disimpan sudah melewati sanitasi credential/email dan batas ukuran.",
            "",
        ]
    )
    return "\n".join(lines)


def write_report(report: dict[str, Any], output_prefix: Path) -> tuple[Path, Path]:
    output_prefix.parent.mkdir(parents=True, exist_ok=True)
    json_path = output_prefix.with_suffix(".json")
    markdown_path = output_prefix.with_suffix(".md")
    json_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    markdown_path.write_text(render_markdown(report), encoding="utf-8")
    return json_path, markdown_path


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("offline", "live"), default="offline")
    parser.add_argument("--case-id", action="append", dest="case_ids")
    parser.add_argument("--limit", type=int)
    parser.add_argument(
        "--output-prefix",
        type=Path,
        help="Path tanpa ekstensi; default results/baseline-<mode>",
    )
    parser.add_argument(
        "--require-live",
        action="store_true",
        help="Exit non-zero bila mode live tidak benar-benar memanggil model.",
    )
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    output_prefix = args.output_prefix or RESULTS_DIR / f"baseline-{args.mode}"
    report = run_baseline(
        mode=args.mode,
        case_ids=set(args.case_ids) if args.case_ids else None,
        limit=args.limit,
    )
    json_path, markdown_path = write_report(report, output_prefix)
    print(f"JSON report: {json_path}")
    print(f"Markdown report: {markdown_path}")
    print(f"Status counts: {report['summary']['status_counts']}")

    if args.require_live and report["dependencies"]["production_model"] != "PASS":
        return 2
    if report["summary"]["status_counts"].get("FAIL", 0):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
