"""Outline publik deterministik; bukan reasoning, progres, atau kontrak konten wajib."""

import os
import re
from typing import Optional

from release_guard import allow_opt_in
from schemas import ResponsePlan

# Katalog statis: tak ada judul dari pesan, file, riwayat atau instruksi privat.
_CATALOG = {
    "definition": ("Pengertian", "Definition", "definition"),
    "analogy": ("Analogi", "Analogy", "analogy"),
    "mechanism": ("Cara kerja", "How it works", "steps"),
    "worked_example": ("Contoh penerapan", "Worked example", "example"),
    "common_mistakes": ("Kesalahan umum", "Common mistakes", "pitfalls"),
    "next_step": ("Langkah berikutnya", "Next steps", "next_steps"),
    "prerequisites": ("Persiapan", "Prerequisites", "other"),
    "ordered_steps": ("Langkah pengerjaan", "Steps", "steps"),
    "verification": ("Pemeriksaan hasil", "Verification", "other"),
    "result": ("Hasil", "Result", "summary"),
    "code": ("Kode", "Code", "example"),
    "usage_or_limits": ("Penggunaan dan batasan", "Usage and limits", "other"),
    "verdict": ("Pilihan utama", "Verdict", "summary"),
    "aligned_comparison": ("Perbandingan", "Comparison", "comparison"),
    "tradeoffs": ("Pertimbangan", "Tradeoffs", "comparison"),
    "decision_rule": ("Dasar keputusan", "Decision rule", "other"),
    "primary_choice": ("Rekomendasi utama", "Recommendation", "summary"),
    "assumptions": ("Asumsi", "Assumptions", "other"),
    "criteria_used": ("Kriteria penilaian", "Criteria", "other"),
    "allocation": ("Pembagian sumber daya", "Allocation", "other"),
    "schedule": ("Jadwal", "Schedule", "timeline"),
    "contingency_plan": ("Rencana cadangan", "Contingency plan", "risks"),
    "main_finding": ("Temuan utama", "Main finding", "summary"),
    "evidence": ("Bukti", "Evidence", "other"),
    "limitations": ("Batasan", "Limitations", "other"),
    "formula": ("Rumus", "Formula", "other"),
    "substitution": ("Perhitungan", "Calculation", "steps"),
    "what_if": ("Analisis skenario", "What-if analysis", "example"),
    "extracted_data": ("Data dari berkas", "Extracted data", "other"),
    "analysis": ("Analisis", "Analysis", "other"),
    "uncertainty": ("Ketidakpastian", "Uncertainty", "other"),
    "relevant_items": ("Informasi relevan", "Relevant items", "other"),
    "material_deadlines": ("Tenggat penting", "Key deadlines", "timeline"),
    "direct_answer": ("Jawaban utama", "Direct answer", "summary"),
    "material_explanation": ("Penjelasan", "Explanation", "other"),
    "key_calculation_steps": ("Langkah perhitungan", "Calculation steps", "steps"),
    "result_check": ("Pemeriksaan perhitungan", "Result check", "other"),
    "concrete_risk_warning": ("Risiko penting", "Material risks", "risks"),
    "safe_next_action": ("Langkah aman berikutnya", "Safe next action", "next_steps"),
    "file_uncertainty": ("Batasan data berkas", "File uncertainty", "other"),
}
_KINDS = frozenset({"summary", "definition", "analogy", "steps", "diagram", "example", "comparison", "table", "pitfalls", "next_steps", "risks", "timeline", "other"})


def enabled() -> bool:
    requested = os.getenv("AI_RESPONSE_OUTLINE", "false").strip().lower() in {"1", "true", "yes", "on"}
    return allow_opt_in(requested, "outline")


def _language(message: str) -> Optional[int]:
    text = message.casefold()
    # Explicitly requested unsupported language must never silently become ID/EN.
    known = {"indonesia": 0, "indonesian": 0, "inggris": 1, "english": 1}
    explicit = re.findall(r"\b(?:bahasa|language)\s+([\w-]+)", text)
    # Conservatively skip ambiguous English 'in ...' requests too: missing an
    # outline is preferable to imposing the wrong language on headings.
    explicit += re.findall(r"\bin\s+([\w-]+)", text)
    if re.search(r"\b(?:english|inggris)\b", text) and re.search(r"\b(?:indonesian|indonesia)\b", text):
        return None
    if explicit:
        languages = {known.get(name) for name in explicit}
        return languages.pop() if len(languages) == 1 and None not in languages else None
    if re.search(r"\b(jelaskan|bagaimana|bandingkan|buatkan|mengapa|tolong|langkah|cara|dengan|untuk|apa itu)\b", text):
        return 0
    if re.search(r"\b(explain|compare|how|why|please|tutorial|what is|describe)\b", text):
        return 1
    return None


def build_outline(plan: Optional[ResponsePlan], message: str, *, routing_mode: str) -> Optional[dict]:
    if not enabled() or plan is None or routing_mode == "legacy":
        return None
    if (plan.depth_policy != "rich" or not plan.use_headings or plan.length_profile in {"compact", "brief"}
            or plan.explicit_limits or plan.clarify_policy == "ask_first" or plan.output_mode != "chat"):
        return None
    language = _language(message)
    if language is None:
        return None
    sections = []
    for key in dict.fromkeys(plan.optional_sections):
        entry = _CATALOG.get(key)
        if entry:
            sections.append({"id": key, "title": entry[language], "level": 2, "kind": entry[2]})
    if not sections or len(sections) > 12:
        return None
    return {"type": "response_outline", "version": 1, "sections": sections}


def validate_outline(raw: object) -> Optional[dict]:
    """Checkpoint tak tepercaya: menerima katalog persis, menghapus field ekstra."""
    if not isinstance(raw, dict) or raw.get("type") != "response_outline" or type(raw.get("version")) is not int or raw["version"] != 1:
        return None
    sections = raw.get("sections")
    if not isinstance(sections, list) or not 1 <= len(sections) <= 12:
        return None
    clean, seen = [], set()
    language = None
    for section in sections:
        if not isinstance(section, dict):
            return None
        key, title = section.get("id"), section.get("title")
        if not isinstance(key, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", key) or key in seen:
            return None
        entry = _CATALOG.get(key)
        if (entry is None or not isinstance(title, str) or not 1 <= len(title) <= 200
                or title not in entry[:2] or type(section.get("level")) is not int or section["level"] != 2
                or section.get("kind") != entry[2] or section["kind"] not in _KINDS):
            return None
        current_language = entry[:2].index(title)
        if language is not None and language != current_language:
            return None
        language = current_language
        seen.add(key)
        clean.append({"id": key, "title": title, "level": 2, "kind": entry[2]})
    return {"type": "response_outline", "version": 1, "sections": clean}


def render_heading_hint(outline: dict) -> str:
    return (
        "PUBLIC SECTION TITLE HINTS (conditional, not required content):\n"
        "When a planned section is useful and actually written as H2, use its exact title below. "
        "Do not add irrelevant sections or headings just to match this list. Answer all material subquestions; "
        "additional useful headings remain allowed. This is a plan, not a promise or progress report.\n"
        + "\n".join(f"- {section['id']}: ## {section['title']}" for section in outline["sections"])
    )
