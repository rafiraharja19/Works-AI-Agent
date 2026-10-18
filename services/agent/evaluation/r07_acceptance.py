"""R07 bounded acceptance for the configured Gemini and Tavily providers.

The runner uses the real FastAPI chat pipeline and real research stages while
keeping auth/database isolated. It refuses unbounded work: every Gemini SDK
call and Tavily request is counted before network I/O, and a conservative paid
equivalent ceiling is enforced even when the configured accounts are on free
tiers.

Run from ``Backend/ai``::

    python evaluation/r07_acceptance.py --out evaluation/results/r07-acceptance.json

No secret, prompt body, page body, or full answer is written to the report.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import re
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Iterator
from unittest import mock

AI_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

# Official public prices captured for the R07 freeze (USD per million tokens).
GEMINI_PRICES = {
    "gemini-3.1-flash-lite": {"input": 0.25, "output": 1.50},
    "gemini-3.5-flash-lite": {"input": 0.30, "output": 2.50},
}
TAVILY_PAYG_USD_PER_CREDIT = 0.008
PRICE_SOURCES = {
    "gemini": "https://ai.google.dev/gemini-api/docs/pricing",
    "tavily": "https://www.tavily.com/pricing",
}


class BudgetExceeded(RuntimeError):
    """Raised before network I/O when the frozen R07 envelope is exhausted."""


def _int(value: Any) -> int:
    try:
        return max(0, int(value or 0))
    except (TypeError, ValueError):
        return 0


def _usage(value: Any) -> tuple[int, int]:
    usage = getattr(value, "usage_metadata", None)
    if usage is None:
        return 0, 0
    return (
        _int(getattr(usage, "prompt_token_count", None)),
        _int(getattr(usage, "candidates_token_count", None)),
    )


@dataclass
class GeminiCall:
    model: str
    mode: str
    input_tokens: int = 0
    output_tokens: int = 0


@dataclass
class ProviderLedger:
    """Hard call caps plus conservative paid-equivalent accounting."""

    max_gemini_calls: int = 8
    max_tavily_requests: int = 4
    max_paid_equivalent_usd: float = 0.32
    max_input_tokens_per_call: int = 65_000
    default_max_output_tokens: int = 4_096
    gemini: list[GeminiCall] = field(default_factory=list)
    tavily_requests: list[dict[str, Any]] = field(default_factory=list)

    @property
    def tavily_credits(self) -> int:
        return sum(_int(item.get("credits")) for item in self.tavily_requests)

    @property
    def paid_equivalent_usd(self) -> float:
        gemini = 0.0
        for item in self.gemini:
            price = GEMINI_PRICES[item.model]
            gemini += item.input_tokens / 1_000_000 * price["input"]
            gemini += item.output_tokens / 1_000_000 * price["output"]
        return gemini + self.tavily_credits * TAVILY_PAYG_USD_PER_CREDIT

    def _single_call_ceiling(self, model: str, max_output_tokens: int | None) -> float:
        price = GEMINI_PRICES.get(model)
        if price is None:
            raise BudgetExceeded(f"model_not_in_frozen_price_table:{model}")
        output = max(1, min(_int(max_output_tokens) or self.default_max_output_tokens, 16_384))
        return (
            self.max_input_tokens_per_call / 1_000_000 * price["input"]
            + output / 1_000_000 * price["output"]
        )

    def reserve_gemini(self, model: str, mode: str, max_output_tokens: int | None = None) -> GeminiCall:
        if len(self.gemini) >= self.max_gemini_calls:
            raise BudgetExceeded("gemini_call_cap")
        projected = self.paid_equivalent_usd + self._single_call_ceiling(model, max_output_tokens)
        if projected > self.max_paid_equivalent_usd:
            raise BudgetExceeded("paid_equivalent_cap")
        call = GeminiCall(model=model, mode=mode)
        self.gemini.append(call)
        return call

    def observe(self, call: GeminiCall, value: Any) -> None:
        input_tokens, output_tokens = _usage(value)
        # Streaming SDK chunks report cumulative usage. Keep maxima, not sums.
        call.input_tokens = max(call.input_tokens, input_tokens)
        call.output_tokens = max(call.output_tokens, output_tokens)
        if self.paid_equivalent_usd > self.max_paid_equivalent_usd:
            raise BudgetExceeded("paid_equivalent_cap_after_usage")

    def reserve_tavily(self, kind: str, credits: int) -> None:
        if len(self.tavily_requests) >= self.max_tavily_requests:
            raise BudgetExceeded("tavily_request_cap")
        projected = self.paid_equivalent_usd + max(1, credits) * TAVILY_PAYG_USD_PER_CREDIT
        if projected > self.max_paid_equivalent_usd:
            raise BudgetExceeded("paid_equivalent_cap")
        self.tavily_requests.append({"kind": kind, "credits": max(1, credits)})

    def summary(self) -> dict[str, Any]:
        per_model: dict[str, dict[str, int]] = {}
        for call in self.gemini:
            row = per_model.setdefault(call.model, {"calls": 0, "input_tokens": 0, "output_tokens": 0})
            row["calls"] += 1
            row["input_tokens"] += call.input_tokens
            row["output_tokens"] += call.output_tokens
        return {
            "caps": {
                "gemini_calls": self.max_gemini_calls,
                "tavily_requests": self.max_tavily_requests,
                "paid_equivalent_usd": self.max_paid_equivalent_usd,
            },
            "actual": {
                "gemini_calls": len(self.gemini),
                "tavily_requests": len(self.tavily_requests),
                "tavily_credits_conservative": self.tavily_credits,
                "paid_equivalent_usd": round(self.paid_equivalent_usd, 6),
                "models": per_model,
            },
            "price_sources": PRICE_SOURCES,
            "billing_note": "paid equivalent only; actual account tier is not inferred from API keys",
        }


@contextlib.contextmanager
def bounded_provider_calls(ledger: ProviderLedger) -> Iterator[None]:
    """Patch only provider adapters; application planning/gating remains real."""

    import app_state
    import gemini_client
    import tools_web_search
    import web_search

    original_tavily_request = web_search._tavily_request
    original_extract = web_search.tavily_extract

    def patch_models(stack: contextlib.ExitStack, models: Any) -> None:
        original_generate = models.generate_content
        original_stream = models.generate_content_stream

        def generate_content(*args, **kwargs):
            model = str(kwargs.get("model") or "")
            config = kwargs.get("config")
            call = ledger.reserve_gemini(model, "generate_content", getattr(config, "max_output_tokens", None))
            response = original_generate(*args, **kwargs)
            ledger.observe(call, response)
            return response

        def generate_content_stream(*args, **kwargs):
            model = str(kwargs.get("model") or "")
            config = kwargs.get("config")
            call = ledger.reserve_gemini(model, "generate_content_stream", getattr(config, "max_output_tokens", None))
            stream = original_stream(*args, **kwargs)

            def observed():
                for chunk in stream:
                    ledger.observe(call, chunk)
                    yield chunk

            return observed()

        stack.enter_context(mock.patch.object(models, "generate_content", side_effect=generate_content))
        stack.enter_context(mock.patch.object(models, "generate_content_stream", side_effect=generate_content_stream))

    def tavily_request(query: str, num: int, extra_params: dict):
        credits = 2 if (extra_params or {}).get("search_depth") == "advanced" else 1
        ledger.reserve_tavily("search", credits)
        return original_tavily_request(query, num, extra_params)

    def tavily_extract(url: str, query: str = "", max_chars: int = web_search.EXTRACT_MAX_CHARS):
        ledger.reserve_tavily("extract", 1)
        return original_extract(url, query, max_chars)

    with contextlib.ExitStack() as stack:
        patch_models(stack, gemini_client.client.models)
        if app_state.client.models is not gemini_client.client.models:
            patch_models(stack, app_state.client.models)
        stack.enter_context(mock.patch.object(web_search, "_tavily_request", side_effect=tavily_request))
        stack.enter_context(mock.patch.object(web_search, "tavily_extract", side_effect=tavily_extract))
        stack.enter_context(mock.patch.object(tools_web_search, "tavily_extract", side_effect=tavily_extract))
        yield


def _check(name: str, ok: bool, detail: str = "") -> dict[str, Any]:
    return {"check": name, "ok": bool(ok), "detail": detail[:300]}


def _result(title: str, checks: list[dict[str, Any]], **evidence: Any) -> dict[str, Any]:
    return {"title": title, "status": "PASS" if all(item["ok"] for item in checks) else "FAIL", "checks": checks, **evidence}


def research_delivery_status(material: dict[str, Any], report: str) -> tuple[str, bool]:
    reasons = list(material.get("partial_reasons") or [])
    quality_passed = bool((material.get("quality") or {}).get("passed"))
    if reasons:
        explicit = report.startswith("# Laporan riset parsial") and "Status: parsial" in report
        return "partial", explicit
    return "final", bool(report) and quality_passed


def run_outline(client) -> dict[str, Any]:
    import live_verify as lv

    message = (
        "Jelaskan secara mendalam bagaimana cache web bekerja untuk pemula. "
        "Gunakan heading untuk pengertian, cara kerja, contoh penerapan, kesalahan umum, dan pemeriksaan hasil."
    )
    with mock.patch.dict(os.environ, {"AI_RESPONSE_OUTLINE": "true", "AI_DEPTH_POLICY": "rich", "AI_CAPABILITY_REPAIR": "false"}):
        raw = lv.call(client, message)
    outline = next((frame for frame in raw["frames"] if frame.get("type") == "response_outline"), {})
    text = lv.final_text(raw)
    h2 = re.findall(r"(?m)^##\s+(.+?)\s*$", text)
    titles = [str(item.get("title")) for item in outline.get("sections") or []]
    matched = [title for title in titles if title in h2]
    checks = [
        _check("terminal final", raw["telemetry"].get("status") == "final", str(raw["telemetry"].get("status"))),
        _check("outline publik terkirim", bool(titles), str(titles)),
        _check("jawaban memakai heading H2", len(h2) >= 2, str(h2)),
        _check("heading mengikuti outline saat bagiannya dipakai", bool(matched), str(matched)),
    ]
    return _result(
        "heading dan outline aktual",
        checks,
        model=raw["telemetry"].get("actual_model"),
        seconds=raw["seconds"],
        outline_titles=titles,
        h2=h2,
        answer_sha256=__import__("hashlib").sha256(text.encode()).hexdigest(),
    )


def run_diagram(client) -> dict[str, Any]:
    import artifact_tools
    import live_verify as lv

    message = "Jelaskan diagram Mermaid alur cache web dengan langkah rinci dari permintaan, pemeriksaan cache, pengambilan sumber, penyimpanan, hingga respons."
    env = {"AI_ARTIFACT_TOOLS": "true", "AI_RESPONSE_OUTLINE": "false", "AI_DEPTH_POLICY": "rich", "AI_CAPABILITY_REPAIR": "true"}
    with mock.patch.dict(os.environ, env):
        raw = lv.call(client, message)
    done = lv.done_frame(raw)
    artifacts = done.get("artifacts") or []
    diagram = next((item for item in artifacts if item.get("type") == "diagram"), {})
    mermaid = str(diagram.get("content") or diagram.get("mermaid") or "")
    valid = artifact_tools.validate_call("render_diagram", {"title": diagram.get("title"), "mermaid": mermaid})[0] is not None if mermaid else False
    checks = [
        _check("terminal final", raw["telemetry"].get("status") == "final", str(raw["telemetry"].get("status"))),
        _check("artifact diagram dihasilkan model", bool(diagram), str([item.get("type") for item in artifacts])),
        _check("Mermaid lolos validator backend", valid, mermaid[:160]),
        _check("stage drawing_diagram terlihat", any(frame.get("stage") == "drawing_diagram" for frame in raw["frames"]), str([frame.get("stage") for frame in raw["frames"] if frame.get("type") == "status"])),
    ]
    return _result(
        "diagram model aktual",
        checks,
        model=raw["telemetry"].get("actual_model"),
        seconds=raw["seconds"],
        diagram={"title": diagram.get("title"), "mermaid": mermaid},
    )


def run_clarification(client) -> dict[str, Any]:
    import live_verify as lv

    raw, checks = lv.s7_version_clarification(client)
    return _result(
        "klarifikasi dua versi berkas",
        [_check(item["check"], item["ok"], item.get("detail", "")) for item in checks],
        seconds=raw["seconds"],
        provider_calls=(raw["telemetry"].get("provider_calls") or {}).get("total", 0),
    )


def run_research() -> dict[str, Any]:
    from research.budget import ResearchBudget, ResearchBudgetLimits
    from research.stages import ResearchStages
    from web_search import tavily_search

    limits = ResearchBudgetLimits(max_subquestions=2, max_searches=2, max_fetches=4, max_provider_calls=5, time_cap_seconds=180)
    budget = ResearchBudget(limits=limits)
    # The plan is deterministic so the acceptance spends provider budget on
    # evidence extraction/synthesis and cannot drift to third-party pricing pages.
    material: dict[str, Any] = {
        "plan_state": "completed",
        "plan": {
            "subquestions": [
                {
                    "id": "model31",
                    "question": "Berapa harga resmi Gemini 3.1 Flash-Lite?",
                    "keywords": ["site:ai.google.dev/gemini-api/docs/pricing Gemini 3.1 Flash-Lite pricing"],
                    "source_types": ["official"],
                    "time_range": "current",
                },
                {
                    "id": "model35",
                    "question": "Berapa harga resmi Gemini 3.5 Flash-Lite?",
                    "keywords": ["site:ai.google.dev/gemini-api/docs/pricing Gemini 3.5 Flash-Lite pricing"],
                    "source_types": ["official"],
                    "time_range": "current",
                },
            ]
        },
    }
    completed: list[str] = ["planning"]
    def official_pricing_search(query: str, **kwargs: Any) -> dict[str, Any]:
        return tavily_search(query, include_domains=["ai.google.dev"], **kwargs)

    stages = ResearchStages(search_fn=official_pricing_search)
    terminal_error = None
    for stage in ("searching", "reading", "noting", "reconciling", "synthesizing", "quality"):
        job = {
            "query": "Bandingkan harga API resmi Gemini 3.1 Flash-Lite dan Gemini 3.5 Flash-Lite serta jelaskan batas klaim biaya.",
            "options": {"source_types": ["official"], "language": "id"},
            "checkpoint": {"material": material, "completed_stages": completed},
        }
        outcome = stages.run(stage, job, budget)
        material = dict(outcome.get("material") or material)
        if outcome.get("terminal_error"):
            terminal_error = outcome["terminal_error"]
            break
        completed.append(stage)
    sources = [item for item in material.get("read_sources") or [] if item.get("included")]
    claims = list(material.get("claims") or [])
    report = str(material.get("report") or "")
    cited = {int(value) for value in re.findall(r"\[(\d{1,2})\]", report)}
    source_numbers = {int(item["n"]) for item in sources if item.get("n")}
    provenance_ok = bool(claims) and all(claim.get("passage_ids") and claim.get("source_numbers") for claim in claims)
    claim_text = " ".join(str(claim.get("text") or "") for claim in claims)
    delivery_status, delivery_ok = research_delivery_status(material, report)
    checks = [
        _check("tahap riset selesai sampai quality", completed[-1:] == ["quality"] and terminal_error is None, str(completed)),
        _check("sumber halaman nyata dibaca", bool(sources), str([(item.get("domain"), item.get("source_tier")) for item in sources])),
        _check("sumber harga adalah dokumentasi resmi", bool(sources) and all(item.get("source_tier") == "official" for item in sources), str([(item.get("domain"), item.get("source_tier")) for item in sources])),
        _check("claim memiliki passage dan source provenance", provenance_ok, f"claims={len(claims)}"),
        _check("harga model aktual diekstrak", all(value in claim_text for value in ("$0.25", "$1.50", "$0.30", "$2.50")), claim_text),
        _check("sitasi laporan menunjuk sumber dibaca", bool(cited) and cited <= source_numbers, f"cited={sorted(cited)} sources={sorted(source_numbers)}"),
        _check("hasil final atau parsial dinyatakan jujur", delivery_ok, f"{delivery_status}: {material.get('partial_reasons') or []}"),
    ]
    return _result(
        "riset nyata dan provenance",
        checks,
        completed_stages=completed,
        budget=budget.snapshot(),
        source_metadata=[
            {key: item.get(key) for key in ("n", "title", "url", "domain", "source_tier", "published_at", "retrieved_at", "content_hash")}
            for item in sources
        ],
        claim_provenance=[{key: claim.get(key) for key in ("id", "passage_ids", "source_numbers", "date")} for claim in claims],
        quality=material.get("quality"),
        delivery_status=delivery_status,
        partial_reasons=material.get("partial_reasons") or [],
        report_sha256=__import__("hashlib").sha256(report.encode()).hexdigest(),
    )


def freeze_snapshot() -> dict[str, Any]:
    import model_registry

    overrides = [name for name in ("GEMINI_MODEL", "GEMINI_FALLBACK_MODEL", "AI_RESPONSE_OUTLINE", "AI_ARTIFACT_TOOLS", "AI_CANARY_MODE", "AI_CANARY_ALLOWLIST") if os.getenv(name)]
    return {
        "models": sorted(model_registry.MODELS),
        "routing": {
            task: {"primary": row.primary, "fallback": row.fallback, "status": row.status}
            for task, row in sorted(model_registry.ROUTING_TABLE.items())
        },
        "output_budgets": dict(model_registry.OUTPUT_BUDGET_TOKENS),
        "environment_overrides_present": overrides,
        "credentials": {
            "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
            "tavily_configured": bool(os.getenv("TAVILY_API_KEY")),
        },
    }


def main_cli(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "results" / "r07-acceptance.json")
    parser.add_argument("--max-gemini-calls", type=int, default=8)
    parser.add_argument("--max-tavily-requests", type=int, default=4)
    parser.add_argument("--max-paid-equivalent-usd", type=float, default=0.32)
    parser.add_argument("--only", default="", help="Comma-separated: outline,diagram,clarification,research")
    args = parser.parse_args(argv)

    import live_verify as lv
    import main
    from auth import get_current_user
    from fastapi.testclient import TestClient
    from test_support_patching import patch_main

    frozen = freeze_snapshot()
    preflight = [
        _check("model registry tepat", frozen["models"] == sorted(GEMINI_PRICES), str(frozen["models"])),
        _check("tidak ada override konfigurasi", not frozen["environment_overrides_present"], str(frozen["environment_overrides_present"])),
        _check("Gemini key tersedia", frozen["credentials"]["gemini_configured"]),
        _check("Tavily key tersedia", frozen["credentials"]["tavily_configured"]),
    ]
    report: dict[str, Any] = {
        "schema_version": 1,
        "date": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "isolation": "FastAPI chat auth/database mocked in incognito; research persistence skipped; providers real",
        "freeze": frozen,
        "preflight": preflight,
        "scenarios": {},
    }
    if not all(item["ok"] for item in preflight):
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        return 2

    ledger = ProviderLedger(
        max_gemini_calls=max(1, args.max_gemini_calls),
        max_tavily_requests=max(1, args.max_tavily_requests),
        max_paid_equivalent_usd=max(0.01, args.max_paid_equivalent_usd),
    )
    main.app.dependency_overrides[get_current_user] = lambda: lv.USER
    patches = [
        patch_main("check_and_increment", lambda *a, **k: True),
        patch_main("check_burst_guard", lambda *a, **k: True),
        patch_main("list_conversation_files", lambda *a, **k: []),
        patch_main("_maybe_generate_title", lambda **k: None),
    ]
    for patcher in patches:
        patcher.start()
    client = TestClient(main.app)
    failed = False
    selected = {item.strip() for item in args.only.split(",") if item.strip()} or {"outline", "diagram", "clarification", "research"}
    try:
        with bounded_provider_calls(ledger):
            for key, function in (("outline", run_outline), ("diagram", run_diagram), ("clarification", run_clarification)):
                if key not in selected:
                    continue
                try:
                    report["scenarios"][key] = function(client)
                except Exception as exc:  # noqa: BLE001 - evidence must record typed failure
                    report["scenarios"][key] = _result(key, [_check("scenario completed", False, f"{type(exc).__name__}: {exc}")])
                failed = failed or report["scenarios"][key]["status"] != "PASS"
            if "research" in selected:
                try:
                    report["scenarios"]["research"] = run_research()
                except Exception as exc:  # noqa: BLE001
                    report["scenarios"]["research"] = _result("research", [_check("scenario completed", False, f"{type(exc).__name__}: {exc}")])
                failed = failed or report["scenarios"]["research"]["status"] != "PASS"
    finally:
        for patcher in patches:
            patcher.stop()
        main.app.dependency_overrides.pop(get_current_user, None)
    report["provider_budget"] = ledger.summary()
    report["result"] = "FAIL" if failed else "PASS"
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"result": report["result"], "scenarios": {key: value["status"] for key, value in report["scenarios"].items()}, "provider_budget": report["provider_budget"]}, ensure_ascii=False, indent=2))
    return 1 if failed else 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main_cli())
