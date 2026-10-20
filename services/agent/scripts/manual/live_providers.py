"""Uji nyata adapter provider (butuh jaringan dan kunci API). BUKAN bagian test offline.

Kunci dibaca dari lingkungan, tidak pernah ditulis ke file:

    GEMINI_API_KEY=... GROQ_API_KEY=... python scripts/manual/live_providers.py [--only groq|gemini]

Tiap provider diuji dengan: teks biasa, stream, satu putaran tool calling (panggil tool -> kirim hasil -> jawaban akhir),
dan keluaran terstruktur.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from providers import messages as msg  # noqa: E402
from providers.base import TOOL_MODE_ANY, TurnRequest  # noqa: E402
from providers.openai_compat import OpenAICompatAdapter  # noqa: E402
from providers.tools import FunctionDeclaration, Tool  # noqa: E402

GROQ_MODEL = os.getenv("LIVE_GROQ_MODEL", "openai/gpt-oss-120b")
GEMINI_MODEL = os.getenv("LIVE_GEMINI_MODEL", "gemini-3.1-flash-lite")

ADD = Tool([FunctionDeclaration(
    name="add",
    description="Jumlahkan dua bilangan.",
    parameters={"type": "OBJECT", "properties": {"a": {"type": "NUMBER"}, "b": {"type": "NUMBER"}}, "required": ["a", "b"]},
)])


def user(text: str) -> dict:
    return msg.message("user", [msg.text_part(text)])


def check(name: str, ok: bool, detail: str = "") -> bool:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    return ok


def run(adapter, model: str) -> bool:
    results = []
    print(f"== {adapter.name} / {model}")

    r = adapter.generate(TurnRequest(model=model, messages=[user("Jawab satu kata saja: ibu kota Indonesia?")], temperature=0, max_output_tokens=200))
    results.append(check("generate", any(k in r.text.lower() for k in ("jakarta", "nusantara")), repr(r.text[:60])))

    text, finals = "", []
    for delta in adapter.stream(TurnRequest(model=model, messages=[user("Hitung dari 1 sampai 3, dipisah koma.")], temperature=0, max_output_tokens=200)):
        text += delta.text or ""
        finals.append(delta)
    results.append(check("stream", "3" in text and len(finals) > 0, repr(text[:60])))

    history = [user("Berapa 17 + 25? Wajib pakai tool add.")]
    r = adapter.generate(TurnRequest(model=model, messages=history, tools=[ADD], tool_mode=TOOL_MODE_ANY, allowed_tools=["add"], temperature=0, max_output_tokens=300))
    call = r.tool_calls[0] if r.tool_calls else None
    results.append(check("tool call dipaksa", bool(call) and call["name"] == "add", repr(call and call["args"])))
    if call:
        history.append(msg.message("assistant", [call]))
        history.append(msg.message("user", [msg.tool_result_part("add", {"hasil": float(call["args"]["a"]) + float(call["args"]["b"])}, call.get("id"))]))
        final = adapter.generate(TurnRequest(model=model, messages=history, tools=[ADD], temperature=0, max_output_tokens=300))
        results.append(check("jawaban setelah tool result", "42" in final.text, repr(final.text[:60])))

    r = adapter.generate(TurnRequest(
        model=model,
        messages=[user("Buat JSON dengan field nama='Budi' dan umur=30.")],
        response_schema={"type": "object", "properties": {"nama": {"type": "string"}, "umur": {"type": "integer"}}, "required": ["nama", "umur"]},
        temperature=0,
        max_output_tokens=200,
    ))
    parsed = r.parsed
    if hasattr(parsed, "model_dump"):
        parsed = parsed.model_dump()
    results.append(check("keluaran terstruktur", isinstance(parsed, dict) and parsed.get("nama") == "Budi", repr(parsed)))
    return all(results)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=["groq", "gemini"])
    args = parser.parse_args()
    ok = True
    if args.only in (None, "groq"):
        key = os.getenv("GROQ_API_KEY")
        if key:
            ok &= run(OpenAICompatAdapter("https://api.groq.com/openai/v1", lambda: key), GROQ_MODEL)
        else:
            print("GROQ_API_KEY tidak diset; dilewati")
    if args.only in (None, "gemini"):
        key = os.getenv("GEMINI_API_KEY")
        if key:
            from google import genai

            from providers.gemini import GeminiAdapter

            client = genai.Client(api_key=key)
            ok &= run(GeminiAdapter(lambda: client), GEMINI_MODEL)
        else:
            print("GEMINI_API_KEY tidak diset; dilewati")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
