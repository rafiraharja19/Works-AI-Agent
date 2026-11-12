"""Jembatan iterator sinkron ke event loop dengan satu thread per stream."""

from __future__ import annotations

import asyncio
import contextvars
import threading
from collections.abc import AsyncIterator, Callable, Iterator
from typing import TypeVar, cast


T = TypeVar("T")


def run_in_executor_with_context(loop: asyncio.AbstractEventLoop, function: Callable[..., T], *args: object) -> "asyncio.Future[T]":
    """``loop.run_in_executor`` yang membawa contextvars pemanggil (id request, RunContext, penghitung provider); executor polos tidak menyalinnya (21.7-3, AB-02-03)."""
    context = contextvars.copy_context()
    return loop.run_in_executor(None, context.run, function, *args)


async def aiter_in_thread(make_iter: Callable[[], Iterator[T]]) -> AsyncIterator[T]:
    """Buat, iterasikan, dan tutup iterator pada thread daemon yang sama.

    Konteks diambil ketika iterasi async mulai. Hanya satu item boleh tertunda;
    produser menunggu sampai konsumen meminta item berikutnya. Gunakan
    ``contextlib.aclosing`` jika loop konsumen dapat berhenti dengan ``break``.
    Penutupan async menandai berhenti tanpa menunggu operasi sinkron selesai.
    """
    loop: asyncio.AbstractEventLoop = asyncio.get_running_loop()
    context: contextvars.Context = contextvars.copy_context()
    messages: asyncio.Queue[tuple[str, object]] = asyncio.Queue(maxsize=1)
    condition: threading.Condition = threading.Condition()
    stopped: bool = False
    requested: bool = True

    def stop() -> None:
        nonlocal stopped
        with condition:
            stopped = True
            condition.notify_all()

    def wait_for_request() -> bool:
        nonlocal requested
        with condition:
            condition.wait_for(lambda: stopped or requested)
            if stopped:
                return False
            requested = False
            return True

    def request_next() -> None:
        nonlocal requested
        with condition:
            requested = True
            condition.notify()

    def deliver(message: tuple[str, object]) -> None:
        with condition:
            if stopped:
                return
        messages.put_nowait(message)

    def publish(message: tuple[str, object]) -> bool:
        with condition:
            if stopped:
                return False
        try:
            loop.call_soon_threadsafe(deliver, message)
        except RuntimeError:
            # Event loop sudah ditutup; produser tetap menutup iterator sendiri.
            stop()
            return False
        return True

    def produce() -> None:
        iterator: Iterator[T] | None = None
        terminal: tuple[str, object] = ("done", None)
        try:
            iterator = make_iter()
            while wait_for_request():
                try:
                    item = next(iterator)
                except StopIteration:
                    break
                if not publish(("item", item)):
                    return
            else:
                return
        except BaseException as exc:
            terminal = ("error", exc)
        finally:
            if iterator is not None:
                close = getattr(iterator, "close", None)
                if close is not None:
                    try:
                        close()
                    except BaseException as exc:
                        # Pertahankan galat iterasi asli bila penutupan juga gagal.
                        if terminal[0] == "done":
                            terminal = ("error", exc)
        publish(terminal)

    thread: threading.Thread = threading.Thread(target=context.run, args=(produce,), daemon=True, name="sse-stream")
    try:
        thread.start()
        while True:
            kind, payload = await messages.get()
            if kind == "done":
                return
            if kind == "error":
                raise cast(BaseException, payload)
            yield cast(T, payload)
            request_next()
    finally:
        # Tidak join: next() yang sedang berjalan boleh selesai setelah disconnect.
        stop()
