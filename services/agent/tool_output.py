"""Output tool mengalir (14c-2, AS-39): potongan stdout/stderr dari proses yang masih berjalan menjadi frame ``tool_output``.

Alur: executor (thread pemanggil) memanggil :func:`emit` / :class:`Coalescer`; :func:`call` menjalankan tool di thread sendiri dan
menyalurkan potongan itu ke generator agen sebagai item ``("__tool_output__", call_id, stream, text)``; ``ActivityTracker.output`` mengubahnya
menjadi frame SSE ``{"type": "tool_output", "id", "stream", "text"}``. Penerjemah event CLI (23-a) memakai item dan frame yang sama.
Hasil akhir tool (batas total, penyimpanan) tidak berubah: frame ini hanya tampilan sementara.
"""

from __future__ import annotations

import contextvars
import queue
import threading
from contextvars import ContextVar
from typing import Any, Callable, Iterator, Optional

FLUSH_SECONDS = 0.05  # potongan digabung per jendela ini
MAX_FRAME_BYTES = 8 * 1024  # satu frame tidak lebih besar dari ini (UTF-8)
STREAM_NAMES = ("stdout", "stderr")
STREAMING_TOOLS = frozenset({"run_shell"})  # tool yang dijalankan lewat thread penyalur; sisanya dipanggil langsung

Sink = Callable[[str, str], None]  # (stream, text)
_sink: ContextVar[Optional[Sink]] = ContextVar("works_tool_output_sink", default=None)


def emit(stream: str, text: str) -> None:
    """Kirim satu potongan ke penyalur run ini; tanpa penyalur (di luar giliran chat) tidak melakukan apa-apa."""
    sink = _sink.get()
    if sink is not None and text:
        sink(stream, text)


def mute() -> None:
    """Matikan penyaluran di konteks ini (mis. perintah dengan rahasia: potongan tidak bisa disensor dengan andal)."""
    _sink.set(None)


def split_text(text: str, limit: int = MAX_FRAME_BYTES) -> list[str]:
    """Pecah ``text`` menjadi bagian ≤ ``limit`` byte UTF-8 tanpa memotong satu karakter."""
    data = text.encode("utf-8")
    parts: list[str] = []
    start = 0
    while start < len(data):
        end = min(start + limit, len(data))
        while end < len(data) and end > start and (data[end] & 0xC0) == 0x80:  # jangan berhenti di tengah karakter
            end -= 1
        if end == start:  # limit lebih kecil dari satu karakter: ambil satu karakter utuh
            end = start + 1
            while end < len(data) and (data[end] & 0xC0) == 0x80:
                end += 1
        parts.append(data[start:end].decode("utf-8", errors="replace"))
        start = end
    return parts


class Coalescer:
    """Menampung potongan dari thread pembaca; ``flush`` (dipanggil thread pemilik tiap ``FLUSH_SECONDS``) mengirimnya sebagai frame.

    Potongan berurutan dari stream yang sama digabung, lalu dipecah per ``MAX_FRAME_BYTES``. ``budget`` membatasi total byte yang
    dialirkan per stream (sisanya dibuang dari tampilan langsung; hasil akhir tetap utuh)."""

    def __init__(self, budget: int, sink: Callable[[str, str], None] = emit) -> None:
        self._lock = threading.Lock()
        self._pending: list[tuple[str, str]] = []
        self._left = {name: budget for name in STREAM_NAMES}
        self._sink = sink

    def add(self, stream: str, text: str) -> None:
        if text:
            with self._lock:
                self._pending.append((stream, text))

    def flush(self) -> None:
        with self._lock:
            pending, self._pending = self._pending, []
        merged: list[tuple[str, str]] = []
        for stream, text in pending:
            if merged and merged[-1][0] == stream:
                merged[-1] = (stream, merged[-1][1] + text)
            else:
                merged.append((stream, text))
        for stream, text in merged:
            for part in split_text(text):
                size = len(part.encode("utf-8"))
                if self._left.get(stream, 0) < size:  # batas total terlampaui: berhenti mengalir untuk stream ini
                    self._left[stream] = 0
                    break
                self._left[stream] -= size
                self._sink(stream, part)


def call(name: str, call_id: str, fn: Callable[..., Any], *args: Any) -> Iterator[tuple]:
    """Generator: jalankan ``fn(*args)``; untuk tool di ``STREAMING_TOOLS`` yield item ``__tool_output__`` selagi berjalan.

    Dipakai dengan ``result = yield from call(...)``. Konteks (run_context, dll.) disalin ke thread pekerja; pengecualian diteruskan."""
    if name not in STREAMING_TOOLS:
        return fn(*args)
    outbox: queue.SimpleQueue = queue.SimpleQueue()
    box: dict[str, Any] = {}

    def work() -> None:
        _sink.set(lambda stream, text: outbox.put((stream, text)))
        try:
            box["result"] = fn(*args)
        except BaseException as exc:  # noqa: BLE001 - diteruskan ke pemanggil
            box["error"] = exc
        finally:
            outbox.put(None)

    thread = threading.Thread(target=contextvars.copy_context().run, args=(work,), daemon=True, name="tool-output")
    thread.start()
    while (item := outbox.get()) is not None:
        yield ("__tool_output__", call_id, item[0], item[1])
    thread.join()
    if "error" in box:
        raise box["error"]
    return box["result"]
