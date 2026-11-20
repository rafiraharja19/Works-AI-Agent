"""Ukur token keluaran per level Answer length (22.3-c). Perintah ukur live ada di docs/status/fase-22-3c.md.

Tidak membaca DB atau kunci Works: kunci dari variabel lingkungan OPENROUTER_API_KEY. Prompt tetap di terse_prompts.json.
Tiap level dirakit lewat build_prompt dengan route + blok preferensi yang sama seperti jalur chat; yang berbeda hanya level.
Gerbang rencana 22.3-c: hemat terse terhadap brief < 10% = PR ditutup tanpa merge (skrip keluar dengan kode 2).
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AGENT = ROOT / "services" / "agent"
LEVELS = ("standard", "brief", "terse", "detailed")
GATE = 0.10
ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"


def _import_agent():
    # Data lokal diarahkan ke folder sementara: tidak pernah menyentuh %APPDATA%\Works.
    os.environ.setdefault("WORKS_DATA_DIR", tempfile.mkdtemp(prefix="terse-measure-"))
    sys.path.insert(0, str(AGENT))
    import account_memory
    import prompt_builder
    import terse_style
    from schemas import ContextResult, RouteResult

    return account_memory, prompt_builder, terse_style, ContextResult, RouteResult


def load_prompts(path: Path | None = None) -> list[str]:
    return json.loads((path or Path(__file__).with_name("terse_prompts.json")).read_text(encoding="utf-8"))["prompts"]


def build_system(level: str, message: str) -> str:
    """System prompt untuk satu level, sama dengan jalur chat: preferensi eksplisit + (brief/terse) prefers_brief + blok Terse."""
    account_memory, prompt_builder, terse_style, ContextResult, RouteResult = _import_agent()
    route = RouteResult(intent="general", complexity="standard", model="m", prefers_brief=level in {"brief", "terse"})
    context = ContextResult(recent_history=[], current_intent="general", summary="")
    result = prompt_builder.build_prompt(
        message=message,
        route=route,
        context=context,
        account_preferences_text=account_memory.render_preferences_block({"response_length": level}),
        terse_text=terse_style.block(message) if level == "terse" else "",
    )
    return result.system_instruction


def openrouter_transport(model: str, api_key: str, max_tokens: int = 2000):
    def send(system: str, user: str) -> int:
        body = json.dumps({
            "model": model, "temperature": 0, "max_tokens": max_tokens,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        }).encode()
        request = urllib.request.Request(ENDPOINT, body, {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
        for attempt in range(8):
            try:
                with urllib.request.urlopen(request, timeout=120) as response:
                    return int(json.loads(response.read())["usage"]["completion_tokens"])
            except urllib.error.HTTPError as error:
                if error.code not in (402, 429, 503) or attempt == 7:  # 402 in_flight_budget_exhausted: kunci dipakai bersama, tunggu
                    raise RuntimeError(f"HTTP {error.code}: {error.read()[:300]!r}") from error
                time.sleep(int(error.headers.get("Retry-After") or 15))

    return send


def measure(prompts: list[str], send, levels=LEVELS) -> dict:
    tokens = {level: [send(build_system(level, text), text) for text in prompts] for level in levels}
    totals = {level: sum(values) for level, values in tokens.items()}
    saving = 1 - totals["terse"] / totals["brief"] if "terse" in totals and totals.get("brief") else None
    per_prompt = [1 - t / b for t, b in zip(tokens["terse"], tokens["brief"]) if b] if saving is not None else []
    return {
        "prompts": len(prompts), "tokens": tokens, "totals": totals,
        "saving_terse_vs_brief": saving,
        "median_saving_per_prompt": statistics.median(per_prompt) if per_prompt else None,
        "passes_gate": saving is not None and saving >= GATE,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", required=True, help="id model OpenRouter, mis. anthropic/claude-haiku-4.5")
    parser.add_argument("--max-tokens", type=int, default=2000, help="batas token keluaran per jawaban (turunkan bila saldo kecil)")
    parser.add_argument("--out", type=Path, help="tulis hasil JSON ke berkas ini")
    args = parser.parse_args(argv)
    key = os.environ.get("OPENROUTER_API_KEY")
    if not key:
        print("OPENROUTER_API_KEY tidak ada di lingkungan", file=sys.stderr)
        return 1
    result = measure(load_prompts(), openrouter_transport(args.model, key, args.max_tokens))
    result["model"], result["max_tokens"] = args.model, args.max_tokens
    text = json.dumps(result, indent=2, ensure_ascii=False)
    print(text)
    if args.out:
        args.out.write_text(text + "\n", encoding="utf-8")
    return 0 if result["passes_gate"] else 2


if __name__ == "__main__":
    sys.exit(main())
