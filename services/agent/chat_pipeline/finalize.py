"""Finalisasi bersama untuk stream chat normal dan lanjutan ask-user.

Kolektor ini adalah satu-satunya tempat yang menerjemahkan item generator
(``__artifact__``, ``__staged__``, hasil tool, dan teks) ke protokol v1/v2.
Pipeline pemanggil tetap memiliki tanggung jawab atas routing/gate/pause,
tetapi keduanya memakai parser, artifact, dan hasil persistensi yang sama.
"""

from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass
from typing import Any, Callable, Iterable, Iterator

import ascii_repair
import run_context
from pydantic import ValidationError
from artifacts import JSON_MODEL_BY_TYPE, RAW_ARTIFACT_TYPES, parse_artifacts
from schemas import ActionArtifact, ImageArtifact, RawArtifact, TERMINAL_ARTIFACT_TYPES
from response_segments import SegmentStreamer, validate_persistable
from response_telemetry import MAX_MODEL_SWITCHES, sanitize_model_switch, sanitize_model_switch_frame
from stream_filter import ArtifactStreamFilter
from tool_activity import ActivityTracker
from store import tool_checkpoints

MAX_REASONING_CHARS = 20000
import web_images
from web_search import trim_sources_for_ui

EMPTY_REPLY_NOTICE = "_The assistant did not write a reply. The model may have run out of output tokens or stopped after using a tool. Try again or rephrase your request._"


@dataclass
class FinalizedResponse:
    """Nilai kanonik sesudah stream ditutup, sebelum disimpan."""

    content: str
    artifacts: list[Any]
    segments: list[dict[str, Any]] | None
    web_sources: list[dict[str, Any]] | None
    images: list[dict[str, Any]] | None


class ResponseFinalizer:
    """Kolektor item stream dan pembangun hasil canonical untuk kedua jalur."""

    def __init__(
        self,
        *,
        protocol_version: int,
        telemetry: Any,
        grounding_prefix: Iterable[str] = (),
        web_search_tool_names: Iterable[str] = (),
        dedupe: Callable[[list[dict[str, Any]], str], list[dict[str, Any]]] | None = None,
        stage_log: list[str] | None = None,
        clock: Callable[[], float] = time.monotonic,
        images_private: bool = False,
    ) -> None:
        self.v2 = protocol_version >= 2
        self._images_private = images_private
        self.telemetry = telemetry
        self._grounding_prefix = list(grounding_prefix)
        self.grounding_parts: list[str] = []
        self.web_search_tool_names = set(web_search_tool_names)
        self._dedupe = dedupe or _dedupe_by_key
        self.accumulated = ""
        self.pending_operations: list[dict[str, Any]] = []
        self.tool_artifacts: list[Any] = []
        self.seed_artifacts: list[Any] = []
        self.repair_tool_types: list[Any] = []
        self.collected_web_sources: list[dict[str, Any]] = []
        self.collected_images: list[dict[str, Any]] = []
        self.model_switches: list[dict[str, str]] = []
        self.auto_run_announced = False
        self.reasoning = ""  # 14b.B4c: ringkasan pikiran model giliran ini (dibatasi)
        self._clock = clock
        self.text_sent = 0  # R4a: karakter teks jawaban yang sudah dikirim ke klien (token v1 / segment_delta v2)
        self.text_base = 0  # R4a: teks sebelum jeda (resume) yang mendahului teks finalizer ini
        self.reasoning_offset: int | None = None  # R4a: text_offset saat potongan reasoning pertama tiba
        self._reasoning_ms = 0
        self._reasoning_open: float | None = None
        self.activity = ActivityTracker(position=lambda: self.text_base + self.text_sent)  # 14b.B4a + R4a: frame tool_activity (dengan text_offset) dan daftar yang disimpan bersama pesan
        self._call_args: dict[str, dict[str, Any]] = {}  # 14c-5: argumen penuh per call_id, hanya untuk checkpoint Retry (tidak masuk frame)
        self.tool_trace: list[tuple[str, bool]] = []  # (nama tool, berhasil?) untuk pemicu belajar latar (15.4-b)
        self._diagram_active = False
        self._diagram_depth = 0
        self.progress_stages: list[str] = []
        self._stage_log = stage_log
        self.tag_filter = ArtifactStreamFilter(terminal_types=TERMINAL_ARTIFACT_TYPES)
        # Phase 290: blok ```text ditahan sampai pagar penutup lalu dirapikan; yang tampil = yang tersimpan.
        self.ascii_buffer = ascii_repair.TextFenceBuffer() if ascii_repair.enabled() else None
        self.streamer = (
            SegmentStreamer(grounding_provider=lambda: " ".join([*self._grounding_prefix, *self.grounding_parts]))
            if self.v2
            else None
        )

    @property
    def halted(self) -> bool:
        return bool(self.streamer.halted if self.v2 else self.tag_filter.halted)

    def accept_item(self, item: Any) -> list[dict[str, Any]]:
        return list(self.iter_accept_item(item))

    @property
    def reasoning_duration_ms(self) -> int | None:
        """R4a: total waktu berpikir (ms) giliran ini; ``None`` bila tidak ada reasoning."""
        if not self.reasoning:
            return None
        running = int((self._clock() - self._reasoning_open) * 1000) if self._reasoning_open is not None else 0
        return self._reasoning_ms + max(0, running)

    def close_reasoning(self) -> list[dict[str, Any]]:
        """Tutup blok berpikir yang sedang berjalan; satu frame ``reasoning`` tanpa teks membawa durasi akhir."""
        if self._reasoning_open is None:
            return []
        self._reasoning_ms += max(0, int((self._clock() - self._reasoning_open) * 1000))
        self._reasoning_open = None
        return [{"type": "reasoning", "text": "", "duration_ms": self._reasoning_ms, "text_offset": self.reasoning_offset, "final": True}]

    def _diagram_progress(self, active: bool) -> Iterator[dict[str, Any]]:
        self._diagram_depth = self._diagram_depth + 1 if active else max(0, self._diagram_depth - 1)
        active = self._diagram_depth > 0
        if active == self._diagram_active:
            return
        self._diagram_active = active
        stage = "drawing_diagram" if active else "generating"
        self.progress_stages.append(stage)
        if self._stage_log is not None:
            self._stage_log.append(stage)
        yield {"type": "status", "stage": stage}

    def close_diagram(self) -> list[dict[str, Any]]:
        self._diagram_depth = 0
        return list(self._diagram_progress(False))

    def iter_accept_item(self, item: Any) -> Iterator[dict[str, Any]]:
        if self._reasoning_open is not None and not (isinstance(item, tuple) and item[0] == "__reasoning__"):
            yield from self.close_reasoning()  # item pertama setelah berpikir (teks atau tool) mengakhiri durasi berpikir
        if isinstance(item, tuple) and item[0] == "__diagram_progress__":
            yield from self._diagram_progress(bool(item[1]))
        elif isinstance(item, tuple) and item[0] == "__artifact__":
            yield from self.iter_accept_artifact(item[1], tool_artifact=True)
        elif isinstance(item, str):
            yield from self.iter_accept_text(item)
        else:
            yield from self._accept_nonprogress_item(item)

    def _accept_nonprogress_item(self, item: Any) -> list[dict[str, Any]]:
        """Terima satu item standar generator dan kembalikan frame SSE mentah."""

        if isinstance(item, tuple) and item[0] == "__staged__":
            self.pending_operations = item[1]
            return []
        if isinstance(item, tuple) and item[0] == "__model_switch__":
            frame = sanitize_model_switch_frame(item[1] if len(item) > 1 else None)
            if frame is None:
                return []
            db_entry = sanitize_model_switch(frame)
            if db_entry is not None and len(self.model_switches) < MAX_MODEL_SWITCHES:
                self.model_switches.append(db_entry)
            recorder = getattr(self.telemetry, "record_model_switch", None)
            if recorder is not None:
                recorder(frame)
            return [frame]
        if isinstance(item, tuple) and item[0] == "__artifact__":
            return self.accept_artifact(item[1], tool_artifact=True)
        if isinstance(item, tuple) and item[0] == "__reasoning__":
            chunk = str(item[1] or "")
            if not chunk or len(self.reasoning) >= MAX_REASONING_CHARS:
                return []
            chunk = chunk[: MAX_REASONING_CHARS - len(self.reasoning)]
            self.reasoning += chunk
            if self._reasoning_open is None:
                self._reasoning_open = self._clock()
            if self.reasoning_offset is None:
                self.reasoning_offset = self.text_base + self.text_sent
            return [{"type": "reasoning", "text": chunk, "duration_ms": self.reasoning_duration_ms, "text_offset": self.reasoning_offset}]
        if isinstance(item, tuple) and item[0] == "__tool_output__":  # 14c-2: potongan keluaran langsung, tampilan sementara
            frame = self.activity.output(item[1], item[2], item[3])
            return [frame] if frame else []
        if isinstance(item, tuple) and item[0] == "__steer__":  # 14c-6: catatan pengguna sudah disisipkan ke model
            return [self.activity.steer(item[1], item[2], item[3] if len(item) > 3 else None)]
        if isinstance(item, tuple) and item[0] == "__tool_waiting__":
            frame = self.activity.waiting(item[2])
            return [frame] if frame else []
        if isinstance(item, tuple) and item[0] == "__tool_call__":
            frames: list[dict[str, Any]] = []
            if item[1] in self.web_search_tool_names:
                frames.append({"type": "status", "stage": "tool_web_search"})
            if len(item) >= 4:  # 14b.B4a: (nama, argumen, id)
                self.remember_call(item[3], item[1], item[2])
                frame = self.activity.call(item[1], item[2], item[3])
                if frame:
                    frames.append(frame)
            return frames
        if isinstance(item, tuple) and item[0] == "__tool_result__":
            tool_name, tool_response = item[1], item[2]
            result_frames: list[dict[str, Any]] = []
            result_frames.extend(self._state_frames(tool_name, tool_response))
            if len(item) >= 5:
                frame = self.activity.result(item[3], tool_response, item[4])
                if frame:
                    if frame.get("status") == "error" and self._checkpoint_failed_step(frame):
                        frame["retryable"] = True
                        self.activity.mark_retryable(item[3])
                    if isinstance(tool_response, dict) and tool_response.get("auto_source"):
                        frame["auto"] = True
                        self.activity.mark_auto(item[3])
                    result_frames.append(frame)
            if len(self.tool_trace) < 100:
                self.tool_trace.append((str(tool_name), not (isinstance(tool_response, dict) and "error" in tool_response)))
            if self.v2:
                self.grounding_parts.append(json.dumps(tool_response, ensure_ascii=False, default=str)[:20000])
            if isinstance(tool_response, dict) and tool_response.get("auto_source") and not self.auto_run_announced:
                self.auto_run_announced = True  # 18.8: satu baris "dijalankan otomatis" per jawaban
                result_frames.append({"type": "status", "stage": "auto_run"})
                return result_frames
            if tool_name == "web_search":
                self.collected_web_sources.extend(trim_sources_for_ui((tool_response or {}).get("results") or []))
                found = (tool_response or {}).get("images") or []
                self.collected_images.extend(found)
                web_images.register(found, self._images_private)
            return result_frames
        return self.accept_text(str(item))

    def remember_call(self, call_id: Any, name: Any, args: Any) -> None:
        """14c-5: ingat argumen satu panggilan (resume: dari persetujuan tersimpan) supaya langkah yang galat bisa di-retry."""
        if isinstance(call_id, str) and name in tool_checkpoints.RETRYABLE and isinstance(args, dict) and len(self._call_args) < 100:
            self._call_args[call_id] = {"name": name, "args": dict(args)}

    def _checkpoint_failed_step(self, frame: dict[str, Any]) -> bool:
        saved = self._call_args.get(str(frame.get("id")))
        if saved is None:
            return False
        from tools_local import TIERS

        context = run_context.current()
        approval = frame.get("approval") if isinstance(frame.get("approval"), dict) else {}
        permission = approval.get("decision") or ("auto" if frame.get("auto") else None)
        return tool_checkpoints.record(
            str(frame["id"]), context.conversation_id, saved["name"], saved["args"], TIERS.get(saved["name"], "read"), context.channel,
            permission, frame.get("error_code"), run_context.tainted_by(),
        )

    @staticmethod
    def _state_frames(tool_name: str, response: Any) -> list[dict[str, Any]]:
        """Frame keadaan yang diturunkan dari hasil tool tertentu (14b.B4d): daftar todo dan tugas latar."""
        if not isinstance(response, dict) or "error" in response:
            return []
        if tool_name == "todo" and isinstance(response.get("items"), list):
            return [{"type": "todo_update", "items": response["items"]}]
        if tool_name == "delegate" and isinstance(response.get("results"), list):  # 14b.B4b: ringkasan per run subagen; langkahnya lewat GET /api/subagents/runs/{id}/events
            return [
                {"type": "subagent_activity", "run_id": result["run_id"], "profile": result.get("profile"), "status": result.get("status"), "tokens": result.get("tokens"), "task": result.get("task")}
                for result in response["results"] if isinstance(result, dict) and result.get("run_id")
            ]
        if tool_name == "delegate" and response.get("status") == "started" and response.get("background_id"):
            return [{"type": "background_update", "id": response["background_id"], "title": f"{response.get('tasks') or 1} subagent task(s)", "status": "running"}]
        return []

    def accept_text(self, text: str) -> list[dict[str, Any]]:
        return list(self.iter_accept_text(text))

    def iter_empty_notice(self) -> Iterator[dict[str, Any]]:
        """Jawaban tanpa teks, artifact, gambar, atau aksi (model kehabisan token keluaran atau berhenti setelah tool): beri penjelasan, jangan simpan pesan kosong."""

        if (
            self.accumulated.strip()
            or self.tool_artifacts
            or self.seed_artifacts
            or self.collected_images
            or self.pending_operations
            or self.halted
        ):
            return
        yield from self.iter_accept_text(EMPTY_REPLY_NOTICE)
        yield from self.iter_end_text()

    def iter_accept_text(self, text: str) -> Iterator[dict[str, Any]]:
        if self.ascii_buffer is not None:
            text = self.ascii_buffer.feed(text)
            if not text:
                return
        yield from self._iter_emit_text(text)

    def end_text(self) -> list[dict[str, Any]]:
        return list(self.iter_end_text())

    def iter_end_text(self) -> Iterator[dict[str, Any]]:
        """Akhir teks model (selesai, berhenti, atau jeda): keluarkan sisa buffer ASCII. Aman dipanggil berulang."""

        if self.ascii_buffer is None:
            return
        tail = self.ascii_buffer.flush()
        if tail:
            yield from self._iter_emit_text(tail)

    def _emit_text(self, text: str) -> list[dict[str, Any]]:
        return list(self._iter_emit_text(text))

    def _iter_emit_text(self, text: str) -> Iterator[dict[str, Any]]:
        self.accumulated += text
        if self.v2:
            for item in self.streamer.iter_feed(text):
                if isinstance(item, tuple):
                    yield from self._diagram_progress(bool(item[1]))
                else:
                    if item.get("type") == "segment_delta":
                        self.text_sent += len(item.get("text") or "")
                    yield item
        else:
            for kind, value in self.tag_filter.iter_feed(text):
                if kind == "diagram":
                    yield from self._diagram_progress(bool(value))
                elif value:
                    self.text_sent += len(value)
                    yield {"type": "token", "text": value}

    def accept_artifact(self, artifact: Any, *, tool_artifact: bool = False) -> list[dict[str, Any]]:
        return list(self.iter_accept_artifact(artifact, tool_artifact=tool_artifact))

    def iter_accept_artifact(self, artifact: Any, *, tool_artifact: bool = False) -> Iterator[dict[str, Any]]:
        own_diagram = getattr(artifact, "type", "") == "diagram" and not self._diagram_active
        if own_diagram:
            yield from self._diagram_progress(True)
        if tool_artifact:
            self.repair_tool_types.append(artifact)
        if self.v2:
            yield from self.streamer.append_artifact(artifact)
        elif tool_artifact:
            self.tool_artifacts.append(artifact)
        else:
            self.seed_artifacts.append(artifact)
        if own_diagram:
            yield from self._diagram_progress(False)

    def serialized_artifacts(self) -> list[dict[str, Any]]:
        """Artifact yang sudah terakumulasi sebelum jeda (bentuk JSON untuk ``resumable_state``)."""
        items = self.streamer.result().artifacts if self.v2 else [*self.tool_artifacts, *self.seed_artifacts]
        return [item.model_dump(mode="json") for item in items[:50]]

    def conformance_gaps(self, plan: Any) -> list[Any]:
        """Cek Phase 288 tanpa menjalankan repair; resume boleh hanya mengobservasi."""

        if plan is None:
            return []
        from plan_conformance import check_conformance

        try:
            _, tag_artifacts = parse_artifacts(self.accumulated)
        except Exception:
            tag_artifacts = []
        present_types = [getattr(item, "type", "") for item in [*tag_artifacts, *self.repair_tool_types]]
        return check_conformance(self.accumulated, present_types, plan)

    def finalize(self, *, allow_action_artifact: bool = True) -> tuple[list[dict[str, Any]], FinalizedResponse]:
        """Tutup parser, bangun artifact/action, dan hasil dual-write yang dapat dipersist."""

        events: list[dict[str, Any]] = self.close_reasoning()
        events.extend(self.end_text())
        if self.ascii_buffer is not None and self.ascii_buffer.report:
            recorder = getattr(self.telemetry, "record_ascii_repair", None)
            if recorder is not None:
                recorder(self.ascii_buffer.report)
        web_sources = self._dedupe(self.collected_web_sources, "url") or None
        images = self._dedupe(self.collected_images, "image_url") or None
        if self.v2:
            events.extend(self.streamer.finish(web_sources))
            events.extend(self.close_diagram())
            if self.pending_operations and allow_action_artifact:
                action = _action_artifact(self.pending_operations)
                events.extend(self.streamer.replace_artifacts_with(action))
            result = self.streamer.result()
            self.telemetry.record_segments(result.segments)
            self.telemetry.record_artifact_parse(self.accumulated, result.artifacts)
            self.activity.clamp_offsets(self.text_base + sum(len(seg.get("text") or "") for seg in result.segments if seg.get("type") == "markdown"))
            return events, FinalizedResponse(
                content=result.content,
                artifacts=result.artifacts,
                segments=validate_persistable(result.segments),
                web_sources=web_sources,
                images=images,
            )

        tail = self.tag_filter.flush()
        events.extend(self.close_diagram())
        if tail:
            events.append({"type": "token", "text": tail})
        try:
            truncated_chars = self.tag_filter.truncated_chars
            complete_prefix = self.accumulated[:-truncated_chars] if truncated_chars else self.accumulated
            content, artifacts = parse_artifacts(complete_prefix)
            if truncated_chars:
                fallback = "_Visual tidak lengkap dan tidak ditampilkan._"
                content = (content.rstrip() + "\n\n" + fallback).lstrip()
                events.append({"type": "token", "text": "\n\n" + fallback})
        except Exception as exc:
            self.telemetry.record_parser_failure(exc)
            raise
        artifacts = [*artifacts, *self.tool_artifacts, *self.seed_artifacts]
        if self.pending_operations and allow_action_artifact:
            artifacts = [_action_artifact(self.pending_operations)]
        self.telemetry.record_artifact_parse(self.accumulated, artifacts)
        self.activity.clamp_offsets(self.text_base + len(content))
        if artifacts:
            events.append({"type": "artifacts", "artifacts": [item.model_dump() for item in artifacts]})
        return events, FinalizedResponse(
            content=content,
            artifacts=artifacts,
            segments=None,
            web_sources=web_sources,
            images=images,
        )


def _action_artifact(operations: list[dict[str, Any]]) -> ActionArtifact:
    return ActionArtifact(operations=[{**operation, "id": f"op-{index + 1}"} for index, operation in enumerate(operations)])


def deserialize_earlier_artifacts(raw: Any) -> list[Any]:
    """Rekonstruksi artifact tersimpan dari ``resumable_state["earlier_artifacts"]`` menjadi model Pydantic valid."""
    if not isinstance(raw, list):
        return []
    models: list[Any] = []
    for item in raw[:50]:
        if not isinstance(item, dict):
            continue
        kind = str(item.get("type") or "")
        model = JSON_MODEL_BY_TYPE.get(kind)
        if model is None:
            if kind == "image":
                model = ImageArtifact
            elif kind in RAW_ARTIFACT_TYPES:
                model = RawArtifact
            else:
                continue
        try:
            models.append(model.model_validate(item))
        except ValidationError:
            continue
    return models


def merge_earlier_segments(earlier_models: list[Any], persist_segments: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    """Sisipkan segmen artifact sebelum jeda di depan dan geser ``artifact_index`` segmen sesudahnya agar konsisten dengan ``artifacts``."""
    if not earlier_models:
        return list(persist_segments or [])
    offset = len(earlier_models)
    shifted = [
        {**seg, "artifact_index": seg["artifact_index"] + offset} if isinstance(seg.get("artifact_index"), int) else seg
        for seg in (persist_segments or [])
    ]
    earlier_segments: list[dict[str, Any]] = []
    for index, model in enumerate(earlier_models):
        dumped = model.model_dump(mode="json")
        a_type = str(dumped.get("type") or "")
        base = {"id": f"ea{index}", "status": "complete", "warnings": [], "artifact_index": index}
        if a_type in {"table", "diagram", "chart", "parametric-chart"}:
            earlier_segments.append({**base, "type": "chart" if a_type == "parametric-chart" else a_type, "payload": dumped})
        elif a_type:
            earlier_segments.append({**base, "type": "artifact_ref", "artifact_type": a_type, "title": dumped.get("title")})
    return validate_persistable(earlier_segments) + shifted


async def persist_response(write_message: Callable[..., dict[str, Any]], **kwargs: Any) -> dict[str, Any]:
    """Jembatan persistensi bersama; kegagalan tetap ditangani pipeline pemanggil sesuai checkpoint-nya."""

    return await asyncio.to_thread(write_message, **kwargs)


def terminal_frame(
    protocol_version: int,
    payload: dict[str, Any],
    *,
    include_v1_protocol_fields: bool,
) -> dict[str, Any]:
    """Bentuk frame terminal kanonik tanpa mengubah kontrak legacy resume yang lebih lama."""

    v2 = protocol_version >= 2
    if v2:
        return {"type": "response_done", "protocol_version": 2, **payload}
    if include_v1_protocol_fields:
        return {"type": "done", "protocol_version": 1, "segments": None, "artifacts": None, **payload}
    return {"type": "done", **payload}


def _dedupe_by_key(items: list[dict[str, Any]], key: str) -> list[dict[str, Any]]:
    seen: set[str] = set()
    result: list[dict[str, Any]] = []
    for item in items:
        value = str(item.get(key) or "")
        if value and value not in seen:
            seen.add(value)
            result.append(item)
    return result
