"""
artifacts.py

Parsing <artifact type="..."> dari teks jawaban Gemini + validasi payload
sesuai tipe. Modul ini mengumpulkan list artifact dan menghentikan
pengumpulan setelah artifact terminal valid. Keputusan kapan artifact dipakai
tetap tugas DYNAMIC_SYSTEM_INSTRUCTION di prompt_builder.py.
"""

import json
import re
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Optional, Tuple, List

import run_context
from pydantic import ValidationError

from schemas import (
    ArtifactPayload,
    ArtifactSource,
    CarouselArtifact,
    TableArtifact,
    ActionArtifact,
    RawArtifact,
    SuggestionsArtifact,
    FeaturedCardArtifact,
    ComparisonCardArtifact,
    OptionsCardArtifact,
    RecipeArtifact,
    ChartArtifact,
    RecommendationCarouselArtifact,
    QuizArtifact,
    KpiCardArtifact,
    ProgressArtifact,
    StatusArtifact,
    AudioArtifact,
    FileArtifact,
    ParametricChartArtifact,
    TERMINAL_ARTIFACT_TYPES,
)

import logging

logger = logging.getLogger(__name__)


ARTIFACT_TAG_PATTERN = re.compile(
    r'<artifact type="(?P<type>[a-z-]+)"'
    r'(?: title="(?P<title>[^"]*)")?'
    r'(?: display="(?P<display>[a-z]*)")?'
    r'>'
    r'(?P<body>.*?)'
    r'</artifact>',
    re.DOTALL,
)

JSON_MODEL_BY_TYPE = {
    "carousel": CarouselArtifact,
    "table": TableArtifact,
    "action": ActionArtifact,
    "suggestions": SuggestionsArtifact,
    "featured-card": FeaturedCardArtifact,
    "comparison-card": ComparisonCardArtifact,
    "options-card": OptionsCardArtifact,
    "recipe": RecipeArtifact,
    "chart": ChartArtifact,
    "recommendation-carousel": RecommendationCarouselArtifact,
    "quiz": QuizArtifact,
    "kpi-card": KpiCardArtifact,
    "progress": ProgressArtifact,
    "status": StatusArtifact,
    "audio": AudioArtifact,
    "file": FileArtifact,
    "parametric-chart": ParametricChartArtifact,
}

RAW_ARTIFACT_TYPES = {"web-app", "document", "diagram"}

MERMAID_KEYWORDS = (
    "graph", "flowchart", "sequenceDiagram", "classDiagram",
    "stateDiagram", "erDiagram", "gantt", "pie", "mindmap", "journey",
)

WEB_APP_MAX_BYTES = 100 * 1024
DOCUMENT_MAX_CHARS = 20_000
ALLOWED_SCRIPT_SRC_PREFIXES = (
    "https://cdn.tailwindcss.com",
    "https://cdnjs.cloudflare.com/",
)


def _strip_code_fence(text: str) -> str:
    """Buang pembungkus ```json ... ``` kalau model menambahkannya."""

    text = text.strip()

    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()

    return text


def _validate_json_artifact(
    artifact_type: str,
    title: Optional[str],
    body: str,
) -> Optional[ArtifactPayload]:
    try:
        data = json.loads(_strip_code_fence(body))
    except json.JSONDecodeError as exc:
        logger.warning(f"JSON artifact tidak valid ({artifact_type}): {type(exc).__name__}")
        return None

    if not isinstance(data, dict):
        return None

    data.setdefault("type", artifact_type)
    data.setdefault("schema_version", "1.0")

    if title and "title" not in data:
        data["title"] = title

    model = JSON_MODEL_BY_TYPE[artifact_type]

    try:
        return model.model_validate(data)
    except ValidationError as exc:
        logger.warning(f"validasi artifact gagal ({artifact_type}): {type(exc).__name__}")
        return None


_source: ContextVar[Optional[tuple[str, str]]] = ContextVar("works_artifact_source", default=None)
DEFAULT_SOURCE = ("model", "AI model")
MAX_NOTED_SOURCES = 20


def note_source(source_type: str, name: str) -> None:
    """Catat skill/plugin yang baru dimuat di run ini (dipanggil `use_skill`). Di luar run (tanpa `task_id`) tidak berefek."""
    context = run_context.current()
    if context.task_id and len(context.artifact_sources) < MAX_NOTED_SOURCES:
        context.artifact_sources.append((source_type, name))


def current_source() -> tuple[str, str]:
    """`source_scope` aktif, lalu skill/plugin terakhir yang dimuat di run ini, lalu model."""
    scoped = _source.get()
    if scoped:
        return scoped
    noted = run_context.current().artifact_sources
    return noted[-1] if noted else DEFAULT_SOURCE


@contextmanager
def source_scope(source_type: str, name: str):
    """Artifact web-app yang dibuat di dalam blok ini membawa ``source`` ini (plugin atau skill); di luar blok = model (14b.B3f)."""
    token = _source.set((source_type, name))
    try:
        yield
    finally:
        _source.reset(token)


def _validate_raw_artifact(
    artifact_type: str,
    title: Optional[str],
    body: str,
    display: Optional[str] = None,
) -> Optional[ArtifactPayload]:
    content = body.strip()

    if not content:
        return None

    if artifact_type == "web-app":
        if len(content.encode("utf-8")) > WEB_APP_MAX_BYTES:
            logger.warning("web-app melebihi 100KB, ditolak.")
            return None

        for match in re.finditer(
            r'<script[^>]+src=["\']([^"\']+)["\']',
            content,
            re.IGNORECASE,
        ):
            src = match.group(1)

            if not any(
                src.startswith(prefix)
                for prefix in ALLOWED_SCRIPT_SRC_PREFIXES
            ):
                logger.warning("script src web-app di luar allowlist; ditolak")
                return None

    elif artifact_type == "document":
        if len(content) > DOCUMENT_MAX_CHARS:
            logger.warning("document melebihi batas karakter, ditolak.")
            return None

    elif artifact_type == "diagram":
        if not content.lstrip().startswith(MERMAID_KEYWORDS):
            logger.warning("diagram tidak diawali keyword Mermaid, ditolak.")
            return None

    # Coercion aman, BUKAN validasi Pydantic langsung dari nilai mentah --
    # nilai attribute display yang typo/tidak dikenal jatuh ke default
    # "inline" alih-alih menggagalkan seluruh artifact (field ini kosmetik,
    # tidak layak membuat widget yang sudah tervalidasi jadi hilang).
    display_hint = "panel" if display == "panel" else "inline"

    try:
        return RawArtifact(
            type=artifact_type,
            title=title,
            content=content,
            display_hint=display_hint,
            source=ArtifactSource(type=current_source()[0], name=current_source()[1]) if artifact_type == "web-app" else None,
        )
    except ValidationError as exc:
        logger.warning(f"validasi RawArtifact gagal: {type(exc).__name__}")
        return None


def validate_artifact_tag(
    artifact_type: str,
    title: Optional[str],
    body: str,
    display: Optional[str] = None,
) -> Optional[ArtifactPayload]:
    """Validasi SATU tag artifact (dipakai parse_artifacts dan streamer segmen)."""

    if artifact_type in JSON_MODEL_BY_TYPE:
        return _validate_json_artifact(artifact_type, title, body)
    if artifact_type in RAW_ARTIFACT_TYPES:
        return _validate_raw_artifact(artifact_type, title, body, display)
    logger.warning(f"Tipe artifact tidak dikenal: {artifact_type}")
    return None


def repair_json_body(body: str) -> str:
    """Perbaikan deterministik SATU kali untuk JSON artifact yang hampir benar: pagar kode, kutip pintar, koma
    penutup, dan teks di luar objek. Tidak menebak/menambah data; hasil tetap harus lolos validasi skema."""

    text = _strip_code_fence(body)
    text = (
        text.replace("\u201c", '"').replace("\u201d", '"').replace("\u2018", "'").replace("\u2019", "'")
    )
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        text = text[start:end + 1]
    return re.sub(r",\s*([}\]])", r"\1", text)


def parse_artifacts(raw_text: str) -> Tuple[str, List[ArtifactPayload]]:
    """
    Kumpulkan SEMUA tag <artifact> valid dalam raw_text, secara berurutan.
    Begitu tag bertipe TERMINAL (lihat TERMINAL_ARTIFACT_TYPES) valid
    ditemukan, pengumpulan berhenti -- tag itu jadi artifact TERAKHIR dalam
    daftar, dan SEMUA teks setelah tag itu (termasuk tag lain kalau ada)
    dibuang, baik dari daftar artifact maupun dari clean_message.

    Return (clean_message, artifacts):
    - clean_message: teks (dipotong sampai akhir tag terminal kalau ada
      artifact terminal ditemukan) dengan SEMUA tag <artifact>...</artifact>
      yang tersisa dibuang -- termasuk yang gagal validasi, supaya tidak ada
      tag mentah atau JSON gagal-parse yang bocor ke pesan yang dilihat user.
    - artifacts: list ArtifactPayload, bisa kosong kalau tidak ada tag valid.
    """

    matches = list(ARTIFACT_TAG_PATTERN.finditer(raw_text))

    artifacts: List[ArtifactPayload] = []
    truncate_at: Optional[int] = None

    for match in matches:
        artifact_type = match.group("type")
        title = match.group("title")
        body = match.group("body")
        display = match.group("display")

        candidate = validate_artifact_tag(artifact_type, title, body, display)

        if candidate is None:
            continue

        artifacts.append(candidate)

        if artifact_type in TERMINAL_ARTIFACT_TYPES:
            truncate_at = match.end()
            break

    text_for_cleanup = raw_text if truncate_at is None else raw_text[:truncate_at]
    clean_message = ARTIFACT_TAG_PATTERN.sub("", text_for_cleanup).strip()

    return clean_message, artifacts
