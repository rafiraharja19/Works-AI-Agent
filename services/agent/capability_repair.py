"""Phase 288: perbaikan terarah -- satu panggilan untuk menambal kapabilitas wajib yang hilang dari jawaban.

Dipanggil SETELAH jawaban utama selesai dan SEBELUM finalisasi segmen/persistensi, hanya bila `plan_conformance` menemukan celah
dan flag `AI_CAPABILITY_REPAIR` aktif. Artifact yang hilang ditambal dengan function calling WAJIB (`mode=ANY`, tool render
Phase 287) sehingga bentuknya dijamin skema; diagram ASCII/code block/tabel yang hilang ditambal dengan satu panggilan teks yang
menulis HANYA bagian yang hilang. Tambahan teks dibuang bila tidak benar-benar mengisi celah. Tanpa celah = nol panggilan tambahan.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

import artifact_tools
from plan_conformance import REPAIRABLE_ARTIFACTS, Gap, has_ascii_diagram, has_code_block, has_markdown_table
from request_context import provider_call_purpose

FLAG_ENV = "AI_CAPABILITY_REPAIR"
TIMEOUT_ENV = "CAPABILITY_REPAIR_TIMEOUT_SECONDS"
MAX_ARTIFACTS_PER_ANSWER = 2
_ANSWER_CONTEXT_CHARS = 12_000

_TEXT_GAP_INSTRUCTIONS = {
    "missing_ascii_diagram": "satu diagram ASCII di dalam blok ```text yang menggambarkan alur/hubungan utama jawaban",
    "missing_table": "satu tabel Markdown yang merangkum perbandingan dalam jawaban (kriteria x opsi)",
}


@dataclass
class RepairResult:
    text: str = ""
    artifacts: list = field(default_factory=list)
    attempted: list[str] = field(default_factory=list)
    filled: list[str] = field(default_factory=list)


def enabled() -> bool:
    """Default `on` sejak Phase 291 (B8: 1/16 giliran bercelah dan tertambal, 15/16 tanpa panggilan tambahan)."""

    return os.getenv(FLAG_ENV, "on").strip().lower() not in {"0", "false", "off", "no"}


def timeout_seconds() -> float:
    try:
        return max(3.0, float(os.getenv(TIMEOUT_ENV, "20")))
    except ValueError:
        return 20.0


def _text_instruction(gap: Gap) -> Optional[str]:
    if gap.code == "missing_code_block":
        return f"satu contoh yang bisa disalin di dalam code block berlabel `{gap.detail}`"
    return _TEXT_GAP_INSTRUCTIONS.get(gap.code)


def _fills(gap: Gap, text: str) -> bool:
    if gap.code == "missing_ascii_diagram":
        return has_ascii_diagram(text)
    if gap.code == "missing_code_block":
        return has_code_block(text, gap.detail)
    if gap.code == "missing_table":
        return has_markdown_table(text)
    return False


def repair(
    message: str,
    answer: str,
    gaps: list[Gap],
    *,
    model: str,
    existing_artifacts: int = 0,
    generate_fn: Optional[Callable[..., str]] = None,
    forced_tool_fn: Optional[Callable[..., list]] = None,
) -> RepairResult:
    """Paling banyak satu panggilan artifact (paksa) + satu panggilan teks. Galat apa pun -> hasil kosong untuk bagian itu."""

    if generate_fn is None or forced_tool_fn is None:
        from gemini_client import generate, generate_forced_tool_calls  # impor malas: tes tidak butuh kunci API

        generate_fn = generate_fn or generate
        forced_tool_fn = forced_tool_fn or generate_forced_tool_calls

    result = RepairResult()
    context = [
        {"role": "user", "text": message},
        {"role": "model", "text": (answer or "")[-_ANSWER_CONTEXT_CHARS:]},
    ]
    with provider_call_purpose("capability_repair"):
        slots = max(0, MAX_ARTIFACTS_PER_ANSWER - existing_artifacts)
        kinds = [gap.detail for gap in gaps if gap.code == "missing_artifact" and gap.detail in REPAIRABLE_ARTIFACTS][:slots]
        if kinds:
            result.attempted += [f"missing_artifact:{kind}" for kind in kinds]
            tool = artifact_tools.tool_for(kinds)
            names = [artifact_tools.TOOL_BY_TYPE[kind] for kind in kinds]
            try:
                calls = forced_tool_fn(
                    contents=context + [{"role": "user", "text": (
                        "Lengkapi jawaban di atas dengan memanggil tool berikut sesuai isinya: " + ", ".join(names)
                        + ". Gunakan hanya data/isi yang sudah ada di jawaban; jangan mengarang angka, URL, atau fakta baru."
                    )}],
                    model=model, tool=tool, function_names=names,
                )
            except Exception:
                calls = []
            for name, args in calls:
                payload, _error = artifact_tools.validate_call(name, args)
                if payload is not None and len(result.artifacts) < slots:
                    result.artifacts.append(payload)
                    result.filled.append(f"missing_artifact:{artifact_tools.RENDER_TOOL_TYPES[name]}")

        # Artifact diagram/table sudah memenuhi kebutuhan visual yang sama.
        # Jangan lanjut ke panggilan teks kedua: selain duplikat di jawaban,
        # dua panggilan berurutan mudah melewati timeout keseluruhan repair.
        visual_filled = set(result.filled)
        text_gaps = [
            gap
            for gap in gaps
            if _text_instruction(gap)
            and not (gap.code == "missing_ascii_diagram" and "missing_artifact:diagram" in visual_filled)
            and not (gap.code == "missing_table" and "missing_artifact:table" in visual_filled)
        ]
        if text_gaps:
            result.attempted += [gap.code for gap in text_gaps]
            wanted = "; ".join(_text_instruction(gap) for gap in text_gaps)
            try:
                addition = generate_fn(
                    contents=context + [{"role": "user", "text": (
                        "Jawaban di atas sudah dikirim ke pengguna. Tulis HANYA tambahan berikut, dalam bahasa yang sama, diawali satu "
                        f"kalimat pengantar singkat: {wanted}. Jangan mengulang isi jawaban, jangan menambah fakta/angka/URL baru, "
                        "jangan menyebut bahwa ini tambahan atau perbaikan."
                    )}],
                    model=model, temperature=0.3, max_output_tokens=1200, fallback_models=[], raise_on_failure=True,
                )
            except Exception:
                addition = ""
            addition = (addition or "").strip()
            filled = [gap for gap in text_gaps if _fills(gap, addition)]
            if filled:
                result.text = addition
                result.filled += [f"{gap.code}:{gap.detail}" if gap.detail else gap.code for gap in filled]
    return result


def report(gaps: list[Gap], result: Optional[RepairResult], *, enabled_flag: bool) -> dict[str, Any]:
    return {
        "gaps": [f"{gap.code}:{gap.detail}" if gap.detail else gap.code for gap in gaps],
        "enabled": enabled_flag,
        "attempted": list(result.attempted) if result else [],
        "filled": list(result.filled) if result else [],
    }
