"""Gelembung progres kanal (14c-7a, AS-38): netral kanal, dipakai Telegram sekarang dan WhatsApp (14c-7b) / run CLI kanal (23-f) nanti.

* ``ProgressState`` mengubah frame SSE pipeline chat (``tool_activity``, ``tool_output``, ``status``) menjadi daftar langkah.
* ``render`` membuat teks gelembung menurut tingkat detail (``summary`` / ``detail``).
* ``ProgressBubble`` satu pesan per giliran: pembaruan digabung (hanya teks terbaru yang dikirim), edit paling cepat tiap ``interval`` detik,
  teks yang sama tidak dikirim ulang, 429 dihormati. Kanal menyuntikkan ``send``/``edit``/``delete``; kegagalan tidak pernah sampai ke pemanggil.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from typing import Any, Awaitable, Callable, Optional

import run_context
import work_mode

logger = logging.getLogger(__name__)

LEVELS = ("off", "summary", "detail")
DEFAULT_LEVEL = "detail"
EDIT_INTERVAL_SECONDS = 1.0  # Telegram: 1 edit per detik per pesan
ERROR_BACKOFF_SECONDS = 5.0
MAX_FAILURES = 3
DETAIL_STEPS = 6
TAIL_CHARS = 100
SUMMARY_CHARS = 90
_ICONS = {"ok": "✓", "error": "✗", "cancelled": "■", "waiting_approval": "⏸", "running": "…"}
_RETRY_AFTER = re.compile(r"retry after (\d+)", re.IGNORECASE)


def _clip(value: Any, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def full_access_prefix(run: Any, channel: str) -> str:
    """``[Full access] `` hanya bila giliran dimulai Full access DAN masih berlaku sekarang (31d.2); selain itu kosong."""
    outcome = getattr(run, "outcome", None) or {}
    if outcome.get(work_mode.TURN_MODE_KEY) != "full_access" or getattr(run, "tainted_by", None) == run_context.WEBHOOK_TAINT:
        return ""
    context = run_context.RunContext(channel=channel, conversation_id=run.conversation_id, team_id=getattr(run, "team_id", None), bot_id=getattr(run, "bot_id", None))
    return "[Full access] " if work_mode.live_mode(context) == "full_access" else ""


class ProgressState:
    def __init__(self) -> None:
        self.steps: list[dict[str, Any]] = []
        self._by_id: dict[str, dict[str, Any]] = {}
        self.tail = ""
        self.tail_id = ""
        self.stage = ""

    def feed(self, payload: dict[str, Any]) -> None:
        kind = payload.get("type")
        if kind == "tool_activity":
            call_id = str(payload.get("id") or "")
            step = self._by_id.get(call_id)
            if step is None:
                step = {"id": call_id}
                self._by_id[call_id] = step
                self.steps.append(step)
            step.update(kind=payload.get("kind"), summary=_clip(payload.get("summary") or payload.get("name") or "Step", SUMMARY_CHARS), status=payload.get("status") or "running", duration_ms=payload.get("duration_ms"))
            if step["status"] != "running" and self.tail_id == call_id:
                self.tail = self.tail_id = ""
        elif kind == "tool_output":
            lines = [line for line in str(payload.get("text") or "").splitlines() if line.strip()]
            if lines:
                self.tail, self.tail_id = _clip(lines[-1], TAIL_CHARS), str(payload.get("id") or "")
        elif kind == "status":
            stage = payload.get("stage")
            self.stage = "retrying" if stage == "retrying" else ""

    @property
    def done(self) -> int:
        return sum(1 for step in self.steps if step.get("kind") != "steer" and step.get("status") in ("ok", "error", "cancelled"))

    def current(self) -> Optional[dict[str, Any]]:
        for step in reversed(self.steps):
            if step.get("kind") != "steer" and step.get("status") in ("running", "waiting_approval"):
                return step
        return None


def render(state: ProgressState, level: str) -> str:
    current = state.current()
    if current is not None and current["status"] == "waiting_approval":
        head = "⏸ Waiting for your approval"
    elif state.stage == "retrying":
        head = "↻ Retrying…"
    else:
        head = "⏳ Working…"
    if level == "detail":
        lines = [head]
        for step in state.steps[-DETAIL_STEPS:]:
            if step.get("kind") == "steer":
                lines.append("↪ Note added")
                continue
            seconds = f" ({step['duration_ms'] / 1000:.1f}s)" if step.get("status") == "ok" and isinstance(step.get("duration_ms"), int) else ""
            lines.append(f"{_ICONS.get(step.get('status'), '…')} {step['summary']}{seconds}")
        if state.tail:
            lines.append(f"   ↳ {state.tail}")
        return "\n".join(lines)
    lines = [head, current["summary"] if current is not None else "Thinking…"]
    if state.done:
        lines.append(f"{state.done} step{'s' if state.done != 1 else ''} done")
    return "\n".join(lines)


Send = Callable[[str], Awaitable[Any]]  # -> id pesan
Edit = Callable[[Any, str], Awaitable[Any]]
Delete = Callable[[Any], Awaitable[Any]]


class ProgressBubble:
    def __init__(self, send: Send, edit: Edit, delete: Delete, *, interval: float = EDIT_INTERVAL_SECONDS, clock: Callable[[], float] = time.monotonic, sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep) -> None:
        self._send, self._edit, self._delete = send, edit, delete
        self.interval, self._clock, self._sleep = interval, clock, sleep
        self.message_id: Any = None
        self._shown = ""
        self._latest = ""
        self._next_at = float("-inf")
        self._failures = 0
        self._closed = False
        self._busy = False
        self._task: Optional[asyncio.Task] = None

    def update(self, text: str) -> None:
        """Simpan teks terbaru; flusher mengirimnya sesuai batas laju. Tidak pernah melempar."""
        if self._closed or self._failures >= MAX_FAILURES:
            return
        self._latest = text
        if self._task is None or self._task.done():
            self._task = asyncio.ensure_future(self._flush())

    async def _flush(self) -> None:
        while not self._closed and self._latest != self._shown and self._failures < MAX_FAILURES:
            wait = self._next_at - self._clock()
            if wait > 0:
                await self._sleep(wait)
            if self._closed:
                return
            text = self._latest
            if text == self._shown:
                return
            self._busy = True
            try:
                if self.message_id is None:
                    self.message_id = await self._send(text)
                else:
                    await self._edit(self.message_id, text)
                self._shown, self._failures, self._next_at = text, 0, self._clock() + self.interval
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - progres hanya tambahan
                self._failures += 1
                retry = _RETRY_AFTER.search(str(exc))
                self._next_at = self._clock() + (float(retry.group(1)) if retry else ERROR_BACKOFF_SECONDS)
                logger.warning("gelembung progres gagal: %s", type(exc).__name__)
            finally:
                self._busy = False

    async def close(self) -> None:
        """Hentikan flusher dan hapus gelembung; bila hapus gagal, sunting jadi "Done." Tidak pernah melempar."""
        self._closed = True
        task = self._task
        if task is not None and not task.done():
            if not self._busy:
                task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        if self.message_id is None:
            return
        try:
            await self._delete(self.message_id)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            try:
                await self._edit(self.message_id, "Done.")
            except Exception:  # noqa: BLE001
                pass
