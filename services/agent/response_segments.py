"""Segmen respons berurutan (protokol v2, Phase 10): teks -> visual -> teks tetap pada posisinya.

Model menyisipkan tag ``<artifact ...>`` di posisi semantiknya di tengah teks. ``SegmentStreamer`` memparse aliran mentah
itu secara inkremental menjadi event SSE v2 (``segment_start`` / ``segment_delta`` / ``segment_complete``) dan sekaligus
membangun daftar segmen kanonik + daftar ``artifacts`` legacy yang konsisten. Stream, penyimpanan, reload, dan retry
memakai fungsi yang SAMA, jadi urutan identik dan tanpa duplikasi.

Aturan ketahanan:
- Markdown mengalir sebagai delta; elemen terstruktur divalidasi PENUH sebelum ``segment_complete``.
- Validasi gagal -> satu perbaikan deterministik (``repair_json_body``) -> bila masih gagal, segmen Markdown ``fallback``
  yang membawa informasi inti. Segmen tidak valid TIDAK PERNAH dipersist dan tidak pernah menggagalkan jawaban utama.
- Kebijakan visual: tabel sederhana (<= 2 baris dan <= 2 kolom) tetap prosa; chart hanya bila datanya nyata (terdukung
  teks jawaban, pesan pengguna, atau hasil tool); visual beruntun tanpa prosa konteks diberi peringatan.
- ``artifact_ref`` hanya referensi ke ``artifacts[artifact_index]`` (tanpa konten ganda). Dual-write: ``content`` = Markdown
  gabungan, ``artifacts`` = array legacy, ``segments`` = urutan kanonik, versi protokol 2.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Iterable, Iterator, Optional

from pydantic import TypeAdapter, ValidationError

from artifacts import ARTIFACT_TAG_PATTERN, JSON_MODEL_BY_TYPE, repair_json_body, validate_artifact_tag
from schemas import (
    RESPONSE_PROTOCOL_VERSION,
    ChartArtifact,
    ParametricChartArtifact,
    ResponseSegment,
    TableArtifact,
    TERMINAL_ARTIFACT_TYPES,
)

import logging

logger = logging.getLogger(__name__)

PROTOCOL_HEADER = "x-response-protocol"
_SEGMENT_ADAPTER = TypeAdapter(ResponseSegment)

OPEN_MARKER = "<artifact"
CLOSE_MARKER = "</artifact>"

MAX_FALLBACK_RAW_CHARS = 1500
MIN_CHART_GROUNDED_RATIO = 0.5
SIMPLE_TABLE_MAX_ROWS = 2
SIMPLE_TABLE_MAX_COLUMNS = 2


def negotiate_protocol(header_value: Optional[str]) -> int:
    """Versi protokol yang dipakai untuk permintaan ini. Klien lama (tanpa header) tetap v1; nilai tak dikenal -> v1."""

    from rollout import is_legacy_request, protocol_cap

    if is_legacy_request() or protocol_cap() < RESPONSE_PROTOCOL_VERSION:  # kohort legacy / kill switch protokol
        return 1
    try:
        requested = int(str(header_value or "1").strip())
    except ValueError:
        return 1
    return RESPONSE_PROTOCOL_VERSION if requested >= RESPONSE_PROTOCOL_VERSION else 1


# ------------------------------------------------------------------
# Kebijakan visual
# ------------------------------------------------------------------

def _digits(token: str) -> str:
    return re.sub(r"[.,\s]", "", token).lstrip("0") or "0"


def _number_set(text: str) -> set[str]:
    return {_digits(m) for m in re.findall(r"\d[\d.,]*", text or "")}


def _value_key(value: float) -> str:
    return _digits(format(value, "g"))


def chart_is_grounded(chart: ChartArtifact, grounding_text: str) -> bool:
    """Data chart nyata: minimal separuh nilainya muncul di teks pendukung (jawaban, pesan pengguna, hasil tool)."""

    values = [v for series in chart.series for v in series.values]
    if not values:
        return False
    known = _number_set(grounding_text)
    hits = sum(1 for v in values if _value_key(v) in known)
    return hits / len(values) >= MIN_CHART_GROUNDED_RATIO


def is_simple_table(table: TableArtifact) -> bool:
    return len(table.rows) <= SIMPLE_TABLE_MAX_ROWS and len(table.columns) <= SIMPLE_TABLE_MAX_COLUMNS


def table_as_prose(table: TableArtifact) -> str:
    lines = []
    for row in table.rows:
        pairs = [f"**{col}**: {cell}" for col, cell in zip(table.columns, row)]
        lines.append("; ".join(pairs))
    heading = f"{table.title}: " if table.title else ""
    return heading + ("\n".join(lines) if len(lines) > 1 else (lines[0] if lines else ""))


# ------------------------------------------------------------------
# Fallback Markdown yang membawa informasi inti
# ------------------------------------------------------------------

def _md_table(columns: list, rows: list) -> str:
    width = max([len(columns)] + [len(r) for r in rows if isinstance(r, list)] or [1])
    head = [str(c) for c in columns] + [""] * (width - len(columns))
    lines = ["| " + " | ".join(head) + " |", "|" + "---|" * width]
    for row in rows:
        if isinstance(row, list):
            cells = [str(c) for c in row] + [""] * (width - len(row))
            lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def _generic_lines(data: dict, limit: int = 12) -> list[str]:
    lines = []
    for key, value in data.items():
        if key in {"type", "schema_version"}:
            continue
        if isinstance(value, (str, int, float, bool)):
            lines.append(f"- **{key}**: {value}")
        elif isinstance(value, list) and value and all(isinstance(v, (str, int, float)) for v in value):
            lines.append(f"- **{key}**: " + ", ".join(str(v) for v in value[:10]))
        if len(lines) >= limit:
            break
    return lines


def fallback_markdown(artifact_type: str, title: Optional[str], body: str) -> str:
    """Teks pengganti untuk artifact yang tidak dapat dirender; sedapat mungkin membawa data intinya."""

    heading = f"**{title}**\n\n" if title else ""
    note = "_Visual tidak dapat ditampilkan; berikut isi intinya._\n\n"
    if artifact_type == "document":
        return (heading + body.strip())[:MAX_FALLBACK_RAW_CHARS * 4]
    if artifact_type == "web-app":
        return heading + "_Widget interaktif tidak dapat ditampilkan._"
    if artifact_type == "diagram":
        raw = body.strip()
        if raw and len(raw) <= MAX_FALLBACK_RAW_CHARS:
            return heading + note + "```text\n" + raw + "\n```"
        return heading + "_Diagram tidak dapat ditampilkan._"

    data: Any = None
    for candidate in (body, repair_json_body(body)):
        try:
            data = json.loads(candidate)
            break
        except (json.JSONDecodeError, TypeError):
            continue
    if isinstance(data, dict):
        if isinstance(data.get("columns"), list) and isinstance(data.get("rows"), list):
            return heading + note + _md_table(data["columns"], data["rows"])
        categories, series = data.get("categories"), data.get("series")
        if isinstance(categories, list) and isinstance(series, list):
            lines = []
            for entry in series:
                if isinstance(entry, dict) and isinstance(entry.get("values"), list):
                    label = entry.get("name") or "Nilai"
                    pairs = ", ".join(f"{c}: {v}" for c, v in zip(categories, entry["values"]))
                    lines.append(f"- **{label}** — {pairs}")
            if lines:
                return heading + note + "\n".join(lines)
        lines = _generic_lines(data)
        if lines:
            return heading + note + "\n".join(lines)
    raw = (body or "").strip()
    if raw and len(raw) <= MAX_FALLBACK_RAW_CHARS:
        return heading + note + "```text\n" + raw + "\n```"
    return heading + "_Visual tidak dapat ditampilkan._"


# ------------------------------------------------------------------
# Streamer
# ------------------------------------------------------------------

@dataclass
class SegmentResult:
    segments: list[dict[str, Any]] = field(default_factory=list)
    artifacts: list[Any] = field(default_factory=list)  # ArtifactPayload (legacy array, urutan sama)
    content: str = ""  # Markdown gabungan (dual-write `messages.content`)
    protocol_version: int = RESPONSE_PROTOCOL_VERSION

    def artifact_dicts(self) -> list[dict[str, Any]]:
        return [a.model_dump(mode="json") for a in self.artifacts]


class SegmentStreamer:
    """Parser inkremental: ``feed(chunk)`` -> event SSE v2; ``finish()`` menutup segmen dan mengembalikan event terakhir.

    ``grounding_provider`` mengembalikan teks pendukung tambahan (pesan pengguna, hasil tool) untuk cek data chart.
    """

    def __init__(
        self,
        terminal_types: Optional[Iterable[str]] = None,
        grounding_provider: Optional[Callable[[], str]] = None,
    ) -> None:
        self._terminal = set(terminal_types if terminal_types is not None else TERMINAL_ARTIFACT_TYPES)
        self._grounding = grounding_provider or (lambda: "")
        self._pending = ""
        self._in_tag = False
        self.halted = False
        self._raw_prose: list[str] = []
        self._md_raw = ""
        self._md_started = False
        self._md_id = ""
        self._md_sent = 0
        self._seq = 0
        self._segments: list[dict[str, Any]] = []
        self._artifacts: list[Any] = []
        self._finished = False
        self._diagram_open = False

    # -- util ------------------------------------------------------
    def _next_id(self) -> str:
        self._seq += 1
        return f"s{self._seq}"

    def _push(self, segment: dict[str, Any], events: list[dict[str, Any]], artifact: Any = None) -> None:
        """Validasi segmen terhadap skema; yang tidak valid TIDAK dipersist (jatuh ke fallback Markdown)."""

        try:
            validated = _SEGMENT_ADAPTER.validate_python(segment).model_dump(mode="json")
        except ValidationError as exc:
            logger.warning(f"segmen tidak valid dibuang: {type(exc).__name__}")
            validated = {
                "id": segment.get("id") or self._next_id(),
                "type": "markdown",
                "status": "fallback",
                "warnings": ["invalid_segment"],
                "text": "_Sebagian isi tidak dapat ditampilkan._",
            }
        previous = self._segments[-1] if self._segments else None
        if validated["type"] not in {"markdown", "citation_group"} and previous and previous["type"] not in {"markdown", "citation_group"}:
            validated["warnings"] = [*validated.get("warnings", []), "visual_without_context"]
        self._segments.append(validated)
        events.append({"type": "segment_start", "segment": {"id": validated["id"], "type": validated["type"], "status": "streaming"}})
        complete: dict[str, Any] = {"type": "segment_complete", "segment": validated}
        if artifact is not None and validated["type"] == "artifact_ref":
            # Hanya di event (transien, bukan bagian segmen tersimpan): klien butuh payload untuk merender referensi saat streaming.
            complete["artifact"] = artifact.model_dump(mode="json")
        events.append(complete)

    # -- markdown --------------------------------------------------
    def _emit_text(self, text: str, events: list[dict[str, Any]]) -> None:
        if not text:
            return
        self._raw_prose.append(text)
        self._md_raw += text
        if not self._md_started:
            if not self._md_raw.strip():
                return
            self._md_started = True
            self._md_id = self._next_id()
            events.append({"type": "segment_start", "segment": {"id": self._md_id, "type": "markdown", "status": "streaming"}})
        visible = self._md_raw.lstrip()
        delta = visible[self._md_sent:]
        if delta:
            self._md_sent = len(visible)
            events.append({"type": "segment_delta", "id": self._md_id, "text": delta})

    def _close_markdown(self, events: list[dict[str, Any]], status: str = "complete") -> None:
        if self._md_started:
            text = self._md_raw.strip()
            segment = {"id": self._md_id, "type": "markdown", "status": status, "warnings": [], "text": text}
            self._segments.append(segment)
            events.append({"type": "segment_complete", "segment": segment})
        self._md_raw, self._md_started, self._md_sent = "", False, 0

    def _emit_markdown_block(self, text: str, events: list[dict[str, Any]], status: str, warnings: Optional[list[str]] = None) -> None:
        """Segmen Markdown utuh (fallback/prosa hasil demosi) pada posisi tag."""

        seg_id = self._next_id()
        segment = {"id": seg_id, "type": "markdown", "status": status, "warnings": warnings or [], "text": text.strip()}
        self._segments.append(segment)
        events.append({"type": "segment_start", "segment": {"id": seg_id, "type": "markdown", "status": "streaming"}})
        events.append({"type": "segment_delta", "id": seg_id, "text": segment["text"]})
        events.append({"type": "segment_complete", "segment": segment})

    # -- tag artifact ----------------------------------------------
    def _register_artifact(self, artifact: Any, events: list[dict[str, Any]], warnings: Optional[list[str]] = None) -> None:
        index = len(self._artifacts)
        self._artifacts.append(artifact)
        seg_type = getattr(artifact, "type", "")
        segment: dict[str, Any] = {"id": self._next_id(), "status": "complete", "warnings": list(warnings or [])}
        if seg_type == "table":
            segment.update(type="table", artifact_index=index, payload=artifact.model_dump(mode="json"))
        elif seg_type in {"chart", "parametric-chart"}:
            segment.update(type="chart", artifact_index=index, payload=artifact.model_dump(mode="json"))
        elif seg_type == "diagram":
            segment.update(type="diagram", artifact_index=index, payload=artifact.model_dump(mode="json"))
        else:
            segment.update(type="artifact_ref", artifact_type=seg_type, artifact_index=index, title=getattr(artifact, "title", None))
        self._push(segment, events, artifact)

    def _handle_tag(self, raw_tag: str, events: list[dict[str, Any]]) -> None:
        match = ARTIFACT_TAG_PATTERN.match(raw_tag)
        if not match:
            self._emit_markdown_block("_Sebagian isi tidak dapat ditampilkan._", events, "fallback", ["malformed_tag"])
            return
        artifact_type, title, body, display = match.group("type"), match.group("title"), match.group("body"), match.group("display")
        candidate = validate_artifact_tag(artifact_type, title, body, display)
        warnings: list[str] = []
        if candidate is None and artifact_type in JSON_MODEL_BY_TYPE:
            repaired = repair_json_body(body)
            if repaired != body.strip():
                candidate = validate_artifact_tag(artifact_type, title, repaired, display)
                if candidate is not None:
                    warnings.append("repaired")
        if candidate is None:
            self._emit_markdown_block(fallback_markdown(artifact_type, title, body), events, "fallback", ["validation_failed"])
            return

        if isinstance(candidate, TableArtifact) and is_simple_table(candidate):
            self._emit_markdown_block(table_as_prose(candidate), events, "complete", ["table_demoted_to_prose"])
            return
        if isinstance(candidate, ChartArtifact):
            grounding = "".join(self._raw_prose) + " " + self._grounding()  # gabung tanpa spasi: potongan chunk tidak boleh memecah angka
            if not chart_is_grounded(candidate, grounding):
                self._emit_markdown_block(
                    fallback_markdown("chart", title or candidate.title, json.dumps(candidate.model_dump(mode="json"))),
                    events, "fallback", ["chart_ungrounded"],
                )
                return
        self._register_artifact(candidate, events, warnings)
        if artifact_type in self._terminal:
            self.halted = True

    # -- API publik ------------------------------------------------
    def feed(self, chunk: str) -> list[dict[str, Any]]:
        return [event for event in self.iter_feed(chunk) if isinstance(event, dict)]

    def iter_feed(self, chunk: str) -> Iterator[dict[str, Any] | tuple[str, bool]]:
        events: list[dict[str, Any]] = []
        if self.halted or self._finished:
            return
        self._pending += chunk
        while True:
            if not self._in_tag:
                idx = self._pending.find(OPEN_MARKER)
                if idx == -1:
                    safe_len = len(self._pending)
                    for k in range(min(len(OPEN_MARKER) - 1, len(self._pending)), 0, -1):
                        if self._pending.endswith(OPEN_MARKER[:k]):
                            safe_len = len(self._pending) - k
                            break
                    self._emit_text(self._pending[:safe_len], events)
                    yield from events
                    events.clear()
                    self._pending = self._pending[safe_len:]
                    break
                self._emit_text(self._pending[:idx], events)
                self._pending = self._pending[idx:]
                if ">" not in self._pending:
                    break
                self._close_markdown(events)
                yield from events
                events.clear()
                self._in_tag = True
                header_end = self._pending.find(">")
                header = ARTIFACT_TAG_PATTERN.fullmatch(self._pending[:header_end + 1] + CLOSE_MARKER)
                if header is not None and header.group("type") == "diagram":
                    self._diagram_open = True
                    yield ("__diagram_progress__", True)
                continue
            idx = self._pending.find(CLOSE_MARKER)
            if idx == -1:
                break
            end = idx + len(CLOSE_MARKER)
            raw_tag, self._pending = self._pending[:end], self._pending[end:]
            self._in_tag = False
            self._handle_tag(raw_tag, events)
            yield from events
            events.clear()
            if self._diagram_open:
                self._diagram_open = False
                yield ("__diagram_progress__", False)
            if self.halted:
                self._pending = ""
                break
        yield from events

    def append_artifact(self, artifact: Any) -> list[dict[str, Any]]:
        """Artifact dari luar aliran teks (mis. ActionArtifact dari function-calling) sebagai referensi di posisi akhir."""

        events: list[dict[str, Any]] = []
        self._close_markdown(events)
        self._register_artifact(artifact, events)
        return events

    def replace_artifacts_with(self, artifact: Any) -> list[dict[str, Any]]:
        """Bila ada operasi bertahap, legacy mengganti seluruh daftar artifact dengan satu ActionArtifact; segmen tetap
        konsisten: segmen artifact lama dibuang dari hasil kanonik dan referensi aksi ditambahkan di akhir."""

        events: list[dict[str, Any]] = []
        self._close_markdown(events)
        self._segments = [s for s in self._segments if s["type"] in {"markdown", "citation_group"}]
        self._artifacts = []
        self._register_artifact(artifact, events)
        return events

    def finish(self, web_sources: Optional[list[dict[str, Any]]] = None) -> list[dict[str, Any]]:
        return [event for event in self.iter_finish(web_sources) if isinstance(event, dict)]

    def iter_finish(self, web_sources: Optional[list[dict[str, Any]]] = None) -> Iterator[dict[str, Any] | tuple[str, bool]]:
        events: list[dict[str, Any]] = []
        if self._finished:
            return
        self._finished = True
        if not self.halted:
            if self._in_tag or self._pending.startswith(OPEN_MARKER):
                # Aliran berakhir di tengah tag (terpotong): jangan bocorkan JSON/HTML mentah; teks sebelumnya tetap utuh.
                self._close_markdown(events)
                self._emit_markdown_block("_Visual tidak lengkap dan tidak ditampilkan._", events, "fallback", ["truncated_artifact"])
            else:
                self._emit_text(self._pending, events)
        self._pending = ""
        yield from events
        events.clear()
        if self._diagram_open:
            self._diagram_open = False
            yield ("__diagram_progress__", False)
        self._close_markdown(events)
        cited = self._cited_sources(web_sources)
        if cited:
            self._push({"id": self._next_id(), "type": "citation_group", "status": "complete", "warnings": [], "sources": cited}, events)
        yield from events

    def _cited_sources(self, web_sources: Optional[list[dict[str, Any]]]) -> list[dict[str, Any]]:
        if not web_sources:
            return []
        prose = "\n".join(s["text"] for s in self._segments if s["type"] == "markdown")
        numbers = {int(n) for group in re.findall(r"\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]", prose) for n in re.findall(r"\d+", group)}
        out = []
        for source in web_sources:
            n = source.get("n")
            if isinstance(n, int) and n in numbers and source.get("url"):
                out.append({"n": n, "url": source["url"], "domain": source.get("domain") or "", "title": source.get("title") or ""})
        return sorted(out, key=lambda s: s["n"])

    def result(self) -> SegmentResult:
        return SegmentResult(
            segments=[dict(s) for s in self._segments],
            artifacts=list(self._artifacts),
            content=flatten_markdown(self._segments),
        )


def flatten_markdown(segments: Iterable[dict[str, Any]]) -> str:
    """Markdown gabungan untuk `messages.content` (dual-write) dan klien lama."""

    return "\n\n".join(s["text"] for s in segments if s.get("type") == "markdown" and s.get("text"))


def build_segments(raw_text: str, **kwargs: Any) -> SegmentResult:
    """Jalur batch dengan parser yang SAMA dengan streaming (dipakai tes paritas stream/reload)."""

    streamer = SegmentStreamer(**{k: v for k, v in kwargs.items() if k in {"terminal_types", "grounding_provider"}})
    streamer.feed(raw_text)
    streamer.finish(kwargs.get("web_sources"))
    return streamer.result()


# ------------------------------------------------------------------
# Rekonstruksi dari event, validasi persist, dan adapter legacy -> v2
# ------------------------------------------------------------------

def segments_from_events(events: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Rekonstruksi segmen final dari urutan event (yang dilakukan klien); delta hanya untuk tampilan progresif."""

    order: list[str] = []
    done: dict[str, dict[str, Any]] = {}
    for event in events:
        kind = event.get("type")
        if kind == "segment_start":
            seg_id = event["segment"]["id"]
            if seg_id not in order:
                order.append(seg_id)
        elif kind == "segment_complete":
            seg = event["segment"]
            done[seg["id"]] = seg
            if seg["id"] not in order:
                order.append(seg["id"])
    return [done[i] for i in order if i in done]


def validate_persistable(segments: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Segmen yang boleh dipersist: skema valid dan status bukan `streaming`. Sisanya dibuang (tidak pernah disimpan)."""

    kept = []
    for segment in segments:
        try:
            validated = _SEGMENT_ADAPTER.validate_python(segment)
        except ValidationError:
            continue
        if validated.status == "streaming":
            continue
        kept.append(validated.model_dump(mode="json"))
    return kept


def legacy_to_segments(content: str, artifacts: Optional[list[dict[str, Any]]]) -> list[dict[str, Any]]:
    """Adapter pesan lama (versi 1): teks lalu artifact di akhir, sesuai perilaku legacy. Baca-saja, tidak dipersist."""

    segments: list[dict[str, Any]] = []
    if content and content.strip():
        segments.append({"id": "s1", "type": "markdown", "status": "complete", "warnings": [], "text": content.strip()})
    for index, artifact in enumerate(artifacts or []):
        if not isinstance(artifact, dict):
            continue
        a_type = str(artifact.get("type") or "")
        seg_id = f"s{len(segments) + 1}"
        base = {"id": seg_id, "status": "complete", "warnings": [], "artifact_index": index}
        if a_type in {"table", "diagram", "chart", "parametric-chart"}:
            segments.append({**base, "type": "chart" if a_type == "parametric-chart" else a_type, "payload": artifact})
        elif a_type:
            segments.append({**base, "type": "artifact_ref", "artifact_type": a_type, "title": artifact.get("title")})
    return segments


def segments_for_row(row: dict[str, Any]) -> list[dict[str, Any]]:
    """Segmen kanonik sebuah baris `messages`: v2 memakai `segments` tersimpan (bila valid); selain itu adapter legacy."""

    version = int(row.get("response_protocol_version") or 1)
    stored = row.get("segments")
    if version >= RESPONSE_PROTOCOL_VERSION and isinstance(stored, list):
        valid = validate_persistable(stored)
        if valid and len(valid) == len(stored):
            return valid
    return legacy_to_segments(str(row.get("content") or ""), row.get("artifacts"))
