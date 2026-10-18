"""Uji Phase 245: iterasi SSE dan I/O sinkron tidak menahan event loop.

Seluruh klien serta dependency autentikasi dipalsukan tanpa mengganti modul global.
Baseline frame diambil dari main sebelum perubahan Phase 245 dengan fixture yang sama.
"""

from __future__ import annotations

import asyncio
import json
import os
import threading
import time
import unittest
from test_support_patching import patch_main
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import ExitStack, aclosing, contextmanager
from types import SimpleNamespace
from typing import Any
from unittest import mock

import httpx


_OFFLINE_ENV: dict[str, str] = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "",
    "PYTHONDONTWRITEBYTECODE": "1",
    "PYTHON_DOTENV_DISABLED": "1",
    "AI_CANARY_MODE": "all",
    "AI_QUALITY_GATE": "off",
    "AI_FOLLOW_UP_CHIPS": "off",
}
_fake_supabase: mock.Mock = mock.Mock()
_fake_supabase.table.side_effect = AssertionError("Query Supabase belum dipalsukan.")
_fake_supabase.rpc.side_effect = AssertionError("RPC Supabase belum dipalsukan.")
_fake_supabase.auth.get_user.side_effect = AssertionError("Autentikasi belum dipalsukan.")
_fake_gemini: mock.Mock = mock.Mock()
_fake_gemini.models.generate_content.side_effect = AssertionError("Gemini belum dipalsukan.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError("Stream Gemini belum dipalsukan.")
_fake_gemini.files.get.side_effect = AssertionError("Pembacaan berkas Gemini belum dipalsukan.")

# Cegah pembacaan .env dan konstruksi klien nyata saat modul pertama kali dimuat.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main
    from chat_pipeline import resume_response
    import conversation_status
    from chat_pipeline import stream_response
    import resume_guard
    import response_telemetry
    import auth
    import rollout
    from schemas import ContextResult, FileContext, PromptResult, RouteResult
    from stream_runtime import aiter_in_thread


_MODEL: str = "gemini-3.1-flash-lite"
_USER: dict[str, str] = {"user_id": "user-1"}
_CONVERSATION: dict[str, Any] = {"id": "conversation-1", "running_summary": None, "title": "Judul uji"}
_CHAT_BODY: dict[str, str] = {"message": "Halo", "conversation_id": "conversation-1"}
_RESUME_BODY: dict[str, Any] = {
    "pending_id": "pending-1",
    "answers": [{"question": "Pilih waktu?", "selected": ["Pagi"]}],
}

# Payload dan urutan ini direkam sebelum main dipindahkan ke thread, bukan diturunkan dari kode baru.
_CHAT_DONE: dict[str, Any] = {
    "type": "done",
    "protocol_version": 1,
    "segments": None,
    "artifacts": None,
    "conversation_id": "conversation-1",
    "message_id": "message-assistant",
    "created_at": "2026-10-07T00:00:00Z",
    "model": _MODEL,
    "route": "GENERAL_CHAT",
    "memory_used": False,
    "sources": None,
    "web_sources": None,
    "images": None,
    "message": "Halo dunia.",
    "file_uris": [],
    "save_failed": False,
}
_CHAT_PREFIX: list[dict[str, Any]] = [
    {"type": "status", "stage": "routing", "conversation_id": "conversation-1"},
    {"type": "status", "stage": "context"},
    {"type": "status", "stage": "generating"},
]
_BASELINE_CHAT_V1: list[dict[str, Any]] = [
    *_CHAT_PREFIX,
    {"type": "token", "text": "Halo "},
    {"type": "token", "text": "dunia."},
    {"type": "status", "stage": "saving"},
    _CHAT_DONE,
]
_MARKDOWN_SEGMENT: dict[str, Any] = {
    "id": "s1", "status": "complete", "warnings": [], "type": "markdown", "text": "Halo dunia.",
}
_BASELINE_CHAT_V2: list[dict[str, Any]] = [
    *_CHAT_PREFIX,
    {"type": "segment_start", "segment": {"id": "s1", "type": "markdown", "status": "streaming"}},
    {"type": "segment_delta", "id": "s1", "text": "Halo "},
    {"type": "segment_delta", "id": "s1", "text": "dunia."},
    {"type": "segment_complete", "segment": _MARKDOWN_SEGMENT},
    {"type": "status", "stage": "saving"},
    {**_CHAT_DONE, "type": "response_done", "protocol_version": 2, "segments": [_MARKDOWN_SEGMENT]},
]
_BASELINE_RESUME: list[dict[str, Any]] = [
    {"type": "status", "stage": "generating"},
    {"type": "token", "text": "Halo "},
    {"type": "token", "text": "dunia."},
    {"type": "status", "stage": "saving"},
    {
        "type": "done", "conversation_id": "conversation-1", "message_id": "message-assistant",
        "model": _MODEL, "route": "ask_user_question_resume", "sources": None, "web_sources": None,
        "images": None, "message": "Halo dunia.", "file_uris": [], "save_failed": False,
    },
]


class _FakeMemory:
    def auto_save(self, *args: Any, **kwargs: Any) -> list[Any]:
        return []


def _simple_agentic(**kwargs: Any) -> Iterator[str]:
    yield "Halo "
    yield "dunia."


def _passthrough_gate(start: Callable[[], Iterator[Any]], **kwargs: Any) -> Iterator[Any]:
    yield from start()


def _pending() -> dict[str, Any]:
    return {
        "id": "pending-1",
        "conversation_id": "conversation-1",
        "tool_name": "ask_user_question",
        "state": {
            "tool_name": "ask_user_question",
            "model": _MODEL,
            "fallback_model": None,
            "system_instruction": "Lanjutkan.",
            "contents": [{"role": "user", "parts": [{"text": "Pilih waktu."}]}],
            "max_output_tokens": 1024,
            "quality_gate": None,
        },
    }


def _insert_message(**kwargs: Any) -> dict[str, str]:
    return {
        "id": "message-user" if kwargs["role"] == "user" else "message-assistant",
        "created_at": "2026-10-07T00:00:00Z",
    }


@contextmanager
def _stream_patches(overrides: dict[str, Any] | None = None) -> Iterator[None]:
    replacements: dict[str, Any] = {
        "check_burst_guard": mock.Mock(return_value=True),
        "check_and_increment": mock.Mock(return_value=True),
        "get_or_create_conversation": mock.Mock(return_value=_CONVERSATION.copy()),
        "prepare_file_contexts": mock.Mock(return_value=([], [], [])),
        "set_ai_status": mock.Mock(return_value=True),
        "prefers_brief_for_user": mock.Mock(return_value=False),
        "classify_message": mock.Mock(return_value=RouteResult("GENERAL_CHAT", "LOW", False, _MODEL)),
        "get_recent_messages": mock.Mock(return_value=[]),
        "build_context": mock.Mock(return_value=ContextResult(recent_history=[])),
        "list_conversation_files": mock.Mock(return_value=[]),
        "preferences_block_for": mock.Mock(return_value=""),
        "build_prompt": mock.Mock(return_value=PromptResult(system_instruction="Instruksi uji.", contents=[])),
        "AccountMemory": _FakeMemory,
        "account_memory_enabled": mock.Mock(return_value=True),
        "insert_message": _insert_message,
        "gated_agentic_stream": _passthrough_gate,
        "generate_agentic_stream": _simple_agentic,
        "resume_agentic_stream": _simple_agentic,
        "touch_conversation": mock.Mock(return_value=None),
        "schedule_summary_refresh": mock.Mock(return_value=None),
        "_maybe_generate_title": mock.Mock(return_value=None),
        "load_pending_tool_call": mock.Mock(side_effect=lambda *args: _pending()),
        "claim_pending_tool_call": mock.Mock(side_effect=lambda *args, **kwargs: {**_pending(), "attempt_id": "a1"}),
        "release_pending_tool_call": mock.Mock(return_value=None),
    }
    replacements.update(overrides or {})
    if not overrides or "finalize_pending_tool_call" not in overrides:
        def finalize_pending(
            _user_id: str, conversation_id: str, _pending_id: str,
            _attempt_id: str, _expected_leaf: str | None,
            message: dict[str, Any], receipt: dict[str, Any], unread: bool = True,
        ) -> dict[str, Any]:
            row = replacements["insert_message"](
                conversation_id=conversation_id,
                role="assistant",
                **message,
            )
            canonical = {
                **receipt,
                "message_id": row["id"],
            }
            return {"outcome": "finalized", "receipt": canonical}

        replacements["finalize_pending_tool_call"] = finalize_pending
    with ExitStack() as stack:
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        stack.enter_context(mock.patch.dict(main.app.dependency_overrides, {auth.get_current_user: lambda: _USER.copy()}))
        stack.enter_context(mock.patch.object(response_telemetry.ResponseTelemetry, "emit", return_value=None))
        for name, replacement in replacements.items():
            stack.enter_context(patch_main(name, replacement))
        yield


def _frames(response: httpx.Response) -> list[dict[str, Any]]:
    return [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]


async def _wait_event(event: threading.Event, timeout: float = 2.0) -> None:
    if not await asyncio.to_thread(event.wait, timeout):
        raise AssertionError("Thread uji tidak mencapai titik yang ditunggu.")


class IteratorOffloadTests(unittest.IsolatedAsyncioTestCase):
    async def test_order_factory_iteration_and_close_share_one_daemon_thread(self) -> None:
        loop_thread: int = threading.get_ident()
        workers: list[threading.Thread] = []
        calls: list[tuple[str, int]] = []

        def make_iter() -> Iterator[int]:
            workers.append(threading.current_thread())
            calls.append(("factory", threading.get_ident()))

            def generate() -> Iterator[int]:
                try:
                    for index in range(100):
                        calls.append(("next", threading.get_ident()))
                        yield index
                finally:
                    calls.append(("close", threading.get_ident()))

            return generate()

        result: list[int] = [item async for item in aiter_in_thread(make_iter)]
        self.assertEqual(result, list(range(100)))
        self.assertEqual(len(workers), 1)
        self.assertTrue(workers[0].daemon)
        self.assertNotEqual(workers[0].ident, loop_thread)
        self.assertEqual({ident for _, ident in calls}, {workers[0].ident})
        self.assertEqual(calls[0][0], "factory")
        self.assertEqual(calls[-1][0], "close")
        await asyncio.to_thread(workers[0].join, 2.0)
        self.assertFalse(workers[0].is_alive())

    async def test_iterator_error_is_raised_after_prior_items_with_original_type_and_message(self) -> None:
        error: ValueError = ValueError("galat setelah item pertama")
        seen: list[str] = []

        def generate() -> Iterator[str]:
            yield "pertama"
            raise error

        with self.assertRaises(ValueError) as caught:
            async for item in aiter_in_thread(generate):
                seen.append(item)
        self.assertEqual(seen, ["pertama"])
        self.assertIs(caught.exception, error)
        self.assertEqual(str(caught.exception), "galat setelah item pertama")

    async def test_factory_error_is_propagated_without_an_item(self) -> None:
        error: LookupError = LookupError("pembuatan iterator gagal")

        def make_iter() -> Iterator[str]:
            raise error

        with self.assertRaises(LookupError) as caught:
            async for _ in aiter_in_thread(make_iter):
                self.fail("Factory yang gagal tidak boleh menghasilkan item.")
        self.assertIs(caught.exception, error)

    async def test_break_closes_sync_generator_on_its_worker_and_thread_exits(self) -> None:
        closed: threading.Event = threading.Event()
        workers: list[threading.Thread] = []
        close_threads: list[int] = []
        result: list[int] = []

        def generate() -> Iterator[int]:
            workers.append(threading.current_thread())
            try:
                for index in range(100):
                    yield index
            finally:
                close_threads.append(threading.get_ident())
                closed.set()

        # Python tidak menutup async generator yang masih direferensikan saat bare break.
        async with aclosing(aiter_in_thread(generate)) as stream:
            async for item in stream:
                result.append(item)
                break
        await _wait_event(closed)
        await asyncio.to_thread(workers[0].join, 2.0)
        self.assertEqual(result, [0])
        self.assertEqual(close_threads, [workers[0].ident])
        self.assertNotEqual(close_threads[0], threading.get_ident())
        self.assertFalse(workers[0].is_alive())

    async def test_backpressure_does_not_advance_next_while_consumer_handles_item(self) -> None:
        produced: list[int] = []
        closed: threading.Event = threading.Event()

        def generate() -> Iterator[int]:
            try:
                for index in range(1000):
                    produced.append(index)
                    yield index
            finally:
                closed.set()

        async with aclosing(aiter_in_thread(generate)) as stream:
            self.assertEqual(await anext(stream), 0)
            await asyncio.sleep(0.05)
            self.assertEqual(produced, [0], "Produser harus menunggu permintaan konsumen berikutnya.")
            self.assertEqual(await anext(stream), 1)
        await _wait_event(closed)

    async def test_cancel_while_next_is_blocked_finishes_under_one_second_then_closes(self) -> None:
        entered: threading.Event = threading.Event()
        release: threading.Event = threading.Event()
        closed: threading.Event = threading.Event()
        workers: list[threading.Thread] = []
        close_threads: list[int] = []

        def generate() -> Iterator[int]:
            workers.append(threading.current_thread())
            try:
                yield 0
                entered.set()
                release.wait(3.0)
                yield 1
            finally:
                close_threads.append(threading.get_ident())
                closed.set()

        stream: AsyncIterator[int] = aiter_in_thread(generate)
        self.assertEqual(await anext(stream), 0)
        task: asyncio.Task[int] = asyncio.create_task(anext(stream))
        try:
            await _wait_event(entered)
            started: float = time.monotonic()
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await asyncio.wait_for(task, 0.8)
            self.assertLess(time.monotonic() - started, 1.0)
            self.assertFalse(closed.is_set(), "next() harus selesai dahulu sebelum close() di thread yang sama.")
        finally:
            release.set()
            await stream.aclose()
            await _wait_event(closed)
            await asyncio.to_thread(workers[0].join, 2.0)
        self.assertEqual(close_threads, [workers[0].ident])
        self.assertFalse(workers[0].is_alive())

    async def test_aclose_does_not_wait_for_slow_sync_finally(self) -> None:
        closing: threading.Event = threading.Event()
        release: threading.Event = threading.Event()
        closed: threading.Event = threading.Event()
        workers: list[threading.Thread] = []

        def generate() -> Iterator[int]:
            workers.append(threading.current_thread())
            try:
                yield 0
            finally:
                closing.set()
                release.wait(3.0)
                closed.set()

        stream: AsyncIterator[int] = aiter_in_thread(generate)
        self.assertEqual(await anext(stream), 0)
        try:
            started: float = time.monotonic()
            await asyncio.wait_for(stream.aclose(), 0.8)
            self.assertLess(time.monotonic() - started, 1.0)
            await _wait_event(closing)
            self.assertFalse(closed.is_set())
        finally:
            release.set()
            await _wait_event(closed)
            await asyncio.to_thread(workers[0].join, 2.0)
        self.assertFalse(workers[0].is_alive())

    async def test_rollout_context_is_copied_when_iteration_begins(self) -> None:
        seen: list[bool] = []

        def make_iter() -> Iterator[bool]:
            seen.append(rollout._legacy_request.get())

            def generate() -> Iterator[bool]:
                yield rollout._legacy_request.get()

            return generate()

        # Membuat objek iterator sebelum set membuktikan snapshot diambil saat iterasi mulai.
        stream: AsyncIterator[bool] = aiter_in_thread(make_iter)
        token = rollout._legacy_request.set(True)
        try:
            self.assertEqual([item async for item in stream], [True])
            self.assertEqual(seen, [True])
        finally:
            rollout._legacy_request.reset(token)


class _SlowAgentic:
    def __init__(self) -> None:
        self.lock: threading.Lock = threading.Lock()
        self.active: int = 0
        self.peak: int = 0
        self.workers: list[int] = []

    def __call__(self, **kwargs: Any) -> Iterator[str]:
        with self.lock:
            self.active += 1
            self.peak = max(self.peak, self.active)
            self.workers.append(threading.get_ident())
        try:
            yield "Halo "
            time.sleep(1.0)
            yield "dunia."
        finally:
            with self.lock:
                self.active -= 1

    def active_count(self) -> int:
        with self.lock:
            return self.active


class StreamIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def _responsive_responses(
        self,
        client: httpx.AsyncClient,
        tasks: list[asyncio.Task[httpx.Response]],
        active_count: Callable[[], int],
    ) -> list[httpx.Response]:
        latencies: list[float] = []
        active_samples: int = 0
        deadline: float = time.monotonic() + 8.0
        try:
            while not all(task.done() for task in tasks):
                scheduled: float = time.monotonic()
                await asyncio.sleep(0.02)
                # Menghitung waktu penjadwalan juga mencegah PASS palsu bila loop baru
                # sempat mengirim health setelah seluruh stream sinkron selesai.
                # Ambang 0,5 dtk (bukan 0,2): membuat thread worker saat tiga stream mulai bersamaan dapat tertunda ratusan ms
                # oleh kontensi GIL di mesin yang sibuk; bug yang dijaga (I/O sinkron di event loop) memblokir >= 1 dtk per chunk.
                self.assertLess(time.monotonic() - scheduled, 0.5, "Event loop tertahan sebelum GET /health.")
                active_before: int = active_count()
                started: float = time.monotonic()
                response: httpx.Response = await client.get("/health")
                elapsed: float = time.monotonic() - started
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["status"], "healthy")
                self.assertLess(elapsed, 0.2, f"/health tertahan {elapsed:.3f} detik.")
                latencies.append(elapsed)
                if active_before > 0 and active_count() > 0:
                    active_samples += 1
                self.assertLess(time.monotonic(), deadline, "Stream palsu tidak selesai tepat waktu.")
            responses: list[httpx.Response] = list(await asyncio.gather(*tasks))
            self.assertGreaterEqual(active_samples, 5, "Harus ada GET /health berulang selama I/O lambat masih aktif.")
            print(f"[Phase 245] /health aktif={active_samples}, maksimum={max(latencies) * 1000:.1f} ms")
            return responses
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    async def test_three_parallel_chat_streams_keep_repeated_health_under_200ms(self) -> None:
        slow: _SlowAgentic = _SlowAgentic()
        with _stream_patches({"generate_agentic_stream": slow}):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                tasks: list[asyncio.Task[httpx.Response]] = [
                    asyncio.create_task(client.post("/api/chat/stream", data=_CHAT_BODY)) for _ in range(3)
                ]
                responses: list[httpx.Response] = await self._responsive_responses(client, tasks, slow.active_count)
        self.assertEqual(slow.peak, 3, "Ketiga stream harus benar-benar berjalan bersamaan.")
        self.assertEqual(len(set(slow.workers)), 3, "Setiap stream memakai satu thread iterasi khusus.")
        self.assertNotIn(threading.get_ident(), slow.workers)
        self.assertEqual(len(responses), 3)
        for response in responses:
            self.assertEqual(response.status_code, 200)
            self.assertEqual(_frames(response), _BASELINE_CHAT_V1)

    async def test_slow_resume_stream_keeps_repeated_health_under_200ms(self) -> None:
        slow: _SlowAgentic = _SlowAgentic()
        with _stream_patches({"resume_agentic_stream": slow}):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                task: asyncio.Task[httpx.Response] = asyncio.create_task(client.post("/api/chat/ask-user-response", json=_RESUME_BODY))
                responses: list[httpx.Response] = await self._responsive_responses(client, [task], slow.active_count)
        self.assertEqual(slow.peak, 1)
        self.assertNotIn(threading.get_ident(), slow.workers)
        self.assertEqual(responses[0].status_code, 200)
        self.assertEqual(_frames(responses[0]), _BASELINE_RESUME)

    async def test_chat_v1_and_v2_payloads_and_frame_order_match_prechange_baseline(self) -> None:
        with _stream_patches():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                for protocol, baseline in (("1", _BASELINE_CHAT_V1), ("2", _BASELINE_CHAT_V2)):
                    with self.subTest(protocol=protocol):
                        response: httpx.Response = await client.post("/api/chat/stream", data=_CHAT_BODY, headers={"X-Response-Protocol": protocol})
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(_frames(response), baseline)

    async def test_resume_payloads_and_frame_order_match_prechange_baseline(self) -> None:
        with _stream_patches():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response: httpx.Response = await client.post("/api/chat/ask-user-response", json=_RESUME_BODY)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(_frames(response), _BASELINE_RESUME)

    async def test_preparation_and_readability_run_in_one_worker_preserving_order(self) -> None:
        loop_thread: int = threading.get_ident()
        for references in (False, True):
            with self.subTest(file_references=references):
                calls: list[tuple[str, int]] = []
                entered: threading.Event = threading.Event()
                finished: threading.Event = threading.Event()
                ref: SimpleNamespace = SimpleNamespace(name="files/uji", display_name="uji.txt", mime_type="text/plain", uri="gemini://uji")

                def recorded(name: str, result: Any) -> Callable[..., Any]:
                    def call(*args: Any, **kwargs: Any) -> Any:
                        calls.append((name, threading.get_ident()))
                        return result
                    return call

                def readable(*args: Any, **kwargs: Any) -> list[str]:
                    calls.append(("readable", threading.get_ident()))
                    entered.set()
                    try:
                        time.sleep(1.0)
                        return []
                    finally:
                        finished.set()

                overrides: dict[str, Any] = {
                    "validate_uploads": recorded("validate", None),
                    "check_burst_guard": recorded("burst", True),
                    "check_and_increment": recorded("quota", True),
                    "get_or_create_conversation": recorded("ownership", _CONVERSATION.copy()),
                    "prepare_file_contexts": recorded("prepare", ([ref], [FileContext.from_gemini_file(ref)], [])),
                    "resolve_file_reference": recorded("resolve", ref),
                    "wait_until_readable": readable,
                }
                body: dict[str, str] = {**_CHAT_BODY, **({"file_references": '["files/uji"]'} if references else {})}
                with _stream_patches(overrides):
                    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                        task: asyncio.Task[httpx.Response] = asyncio.create_task(client.post("/api/chat/stream", data=body))
                        responses: list[httpx.Response] = await self._responsive_responses(client, [task], lambda: int(entered.is_set() and not finished.is_set()))
                self.assertEqual([name for name, _ in calls], ["validate", "burst", "quota", "ownership", "resolve" if references else "prepare", "readable"])
                self.assertEqual(len({thread_id for _, thread_id in calls}), 1)
                self.assertNotIn(loop_thread, {thread_id for _, thread_id in calls})
                self.assertEqual(responses[0].status_code, 200)
                self.assertEqual(_frames(responses[0])[-1]["type"], "done")
                self.assertEqual(_frames(responses[0])[-1]["file_uris"], ["gemini://uji"])

    async def test_resume_claim_validation_and_ownership_use_one_worker(self) -> None:
        calls: list[tuple[str, int]] = []
        validate_state: Callable[..., dict[str, Any]] = resume_guard.validate_resumable_state

        def load(*args: Any, **kwargs: Any) -> dict[str, Any]:
            calls.append(("load", threading.get_ident()))
            return _pending()

        def claim(*args: Any, **kwargs: Any) -> dict[str, Any]:
            calls.append(("claim", threading.get_ident()))
            return {**_pending(), "attempt_id": "a1"}

        def validate(state: dict[str, Any]) -> dict[str, Any]:
            calls.append(("validate", threading.get_ident()))
            return validate_state(state)

        def ownership(**kwargs: Any) -> dict[str, Any]:
            calls.append(("ownership", threading.get_ident()))
            return _CONVERSATION.copy()

        with _stream_patches({"load_pending_tool_call": load, "claim_pending_tool_call": claim, "validate_resumable_state": validate, "get_or_create_conversation": ownership}):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                response: httpx.Response = await client.post("/api/chat/ask-user-response", json=_RESUME_BODY)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(_frames(response), _BASELINE_RESUME)
        # R02 validates the state returned by the fenced claim as well as the
        # pre-claim snapshot, so a swapped generation never reaches provider.
        self.assertEqual([name for name, _ in calls], ["load", "validate", "ownership", "claim", "validate"])
        self.assertEqual(len({thread_id for _, thread_id in calls}), 1)
        self.assertNotIn(threading.get_ident(), {thread_id for _, thread_id in calls})

    async def test_cancelled_preparation_cleans_temp_paths_after_worker_success_or_error(self) -> None:
        loop: asyncio.AbstractEventLoop = asyncio.get_running_loop()
        previous_handler: Callable[..., Any] | None = loop.get_exception_handler()
        loop_errors: list[dict[str, Any]] = []

        def capture_exception(event_loop: asyncio.AbstractEventLoop, context: dict[str, Any]) -> None:
            loop_errors.append(context)

        loop.set_exception_handler(capture_exception)
        self.addCleanup(loop.set_exception_handler, previous_handler)
        for failed in (False, True):
            with self.subTest(worker_error=failed):
                entered: threading.Event = threading.Event()
                release: threading.Event = threading.Event()
                cleaned: threading.Event = threading.Event()
                cleanup_paths: list[str] = []
                ref: SimpleNamespace = SimpleNamespace(name="files/uji", display_name="uji.txt", mime_type="text/plain", uri="gemini://uji")

                def readable(*args: Any, **kwargs: Any) -> list[str]:
                    entered.set()
                    release.wait(3.0)
                    return ["uji.txt"] if failed else []

                def cleanup(path: str) -> None:
                    cleanup_paths.append(path)
                    cleaned.set()

                generate: mock.Mock = mock.Mock(side_effect=_simple_agentic)
                with _stream_patches({
                    "prepare_file_contexts": mock.Mock(return_value=([ref], [FileContext.from_gemini_file(ref)], ["jalur-temp-palsu"])),
                    "wait_until_readable": readable, "cleanup_temp_file": cleanup, "generate_agentic_stream": generate,
                }):
                    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                        task: asyncio.Task[httpx.Response] = asyncio.create_task(client.post("/api/chat/stream", data=_CHAT_BODY))
                        try:
                            await _wait_event(entered)
                            started: float = time.monotonic()
                            task.cancel()
                            with self.assertRaises(asyncio.CancelledError):
                                await asyncio.wait_for(task, 0.8)
                            self.assertLess(time.monotonic() - started, 1.0)
                            self.assertFalse(cleaned.is_set(), "Worker yang masih membaca berkas belum boleh kehilangan path sementara.")
                            generate.assert_not_called()
                        finally:
                            release.set()
                            if not task.done():
                                task.cancel()
                            await asyncio.gather(task, return_exceptions=True)
                            await _wait_event(cleaned)
                            # Callback penyelesaian persiapan harus selesai sebelum patch dilepas.
                            await asyncio.sleep(0.02)
                        self.assertEqual(cleanup_paths, ["jalur-temp-palsu"])
                        generate.assert_not_called()
                        self.assertEqual(loop_errors, [], "Pembatalan persiapan tidak boleh meninggalkan galat task di event loop.")

    async def test_chat_sync_io_inherits_rollout_and_runs_outside_loop_before_done_and_title(self) -> None:
        loop_thread: int = threading.get_ident()
        for image in (False, True):
            with self.subTest(image=image):
                calls: list[tuple[str, int, bool]] = []
                memory_event: dict[str, Any] = {"type": "preference_saved", "key": "uji", "value": "Indonesia"}
                attachment: dict[str, str] = {"file_id": "file-1", "name": "uji.txt", "mime_type": "text/plain"}

                def record(name: str) -> None:
                    calls.append((name, threading.get_ident(), rollout._legacy_request.get()))

                def recorded(name: str, result: Any) -> Callable[..., Any]:
                    def call(*args: Any, **kwargs: Any) -> Any:
                        record(name)
                        return result
                    return call

                def begin(user_id: str) -> str:
                    record("begin")
                    return rollout.begin_request(user_id)

                def insert(**kwargs: Any) -> dict[str, str]:
                    record("insert:" + kwargs["role"])
                    return _insert_message(**kwargs)

                class Memory:
                    def auto_save(self, *args: Any, **kwargs: Any) -> list[Any]:
                        record("auto_save")
                        return [SimpleNamespace(as_event=lambda: memory_event.copy())]

                def gate(start: Callable[[], Iterator[Any]], **kwargs: Any) -> Iterator[Any]:
                    record("gate")
                    yield from start()

                def agentic(**kwargs: Any) -> Iterator[str]:
                    record("agentic")
                    yield from _simple_agentic()

                route: RouteResult = RouteResult("GENERAL_CHAT", "LOW", True, _MODEL, task_kind="IMAGE_GEN" if image else "TEXT")
                overrides: dict[str, Any] = {
                    "begin_rollout_request": begin,
                    "set_ai_status": recorded("status", True),
                    "prefers_brief_for_user": recorded("habit", False),
                    "get_recent_messages": recorded("history", []),
                    "classify_message": mock.Mock(return_value=route),
                    "build_context": recorded("context", ContextResult(recent_history=[])),
                    "retrieve_for_intent": recorded("rag", None),
                    "list_conversation_files": recorded("files", []),
                    "preferences_block_for": recorded("preferences", ""),
                    "store_chat_files": recorded("store", [attachment]),
                    "insert_message": insert,
                    "link_files_to_message": recorded("link", None),
                    "AccountMemory": Memory,
                    "gated_agentic_stream": gate,
                    "generate_agentic_stream": agentic,
                    "generate_image": recorded("image", b"gambar-palsu"),
                    "upload_ai_generated_image": recorded("upload_image", "http://uji.local/gambar.png"),
                    "touch_conversation": recorded("touch", None),
                    "_maybe_generate_title": recorded("title", None),
                }
                conversation: dict[str, Any] = {"id": "conversation-1", "running_summary": None}
                with _stream_patches(overrides), mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off"}):
                    raw: list[str] = [frame async for frame in stream_response._stream_chat_response(
                        message="Halo", conversation=conversation, user_name="Uji", file_refs=[],
                        file_context=None, current_user=_USER, temporary_file_paths=[],
                        upload_candidates=[{"name": "uji.txt", "path": "jalur-temp-palsu", "mime_type": "text/plain"}],
                    )]
                expected_calls: list[str] = [
                    "begin", "status", "habit", "history", "context", "rag", "files", "preferences",
                    "store", "insert:user", "link", "auto_save",
                    *( ["image", "upload_image"] if image else ["gate", "agentic"] ),
                    "insert:assistant", "touch", "status", "title",
                ]
                self.assertEqual([name for name, _, _ in calls], expected_calls)
                self.assertEqual(calls[0][1], loop_thread, "begin_request harus di event loop sebelum I/O stream pertama.")
                self.assertTrue(all(thread_id != loop_thread for _, thread_id, _ in calls[1:]))
                self.assertTrue(all(legacy for _, _, legacy in calls[1:]), "Konteks rollout harus diwariskan ke semua worker.")
                frames: list[dict[str, Any]] = [json.loads(frame.strip()[5:]) for frame in raw]
                kinds: list[str] = [frame["type"] for frame in frames]
                self.assertEqual(kinds[-1], "done")
                self.assertLess(kinds.index("attachments"), kinds.index("preference_saved"))
                self.assertEqual(next(frame for frame in frames if frame["type"] == "preference_saved"), memory_event)
                self.assertFalse(frames[-1]["save_failed"])

    async def test_cancel_stream_does_not_wait_for_blocked_next_or_final_idle_write(self) -> None:
        for resume in (False, True):
            with self.subTest(resume=resume):
                entered: threading.Event = threading.Event()
                release: threading.Event = threading.Event()
                closed: threading.Event = threading.Event()
                idle_started: threading.Event = threading.Event()
                idle_release: threading.Event = threading.Event()
                idle_finished: threading.Event = threading.Event()
                threads: list[threading.Thread] = []
                idle_threads: list[int] = []

                def blocked_agentic(**kwargs: Any) -> Iterator[str]:
                    threads.append(threading.current_thread())
                    try:
                        entered.set()
                        release.wait(3.0)
                        yield "Halo "
                    finally:
                        closed.set()

                def status(conversation_id: str, user_id: str, value: str, **kwargs: Any) -> bool:
                    if value == conversation_status.STATUS_IDLE:
                        idle_threads.append(threading.get_ident())
                        idle_started.set()
                        idle_release.wait(3.0)
                        idle_finished.set()
                    return True

                with _stream_patches({"generate_agentic_stream": blocked_agentic, "resume_agentic_stream": blocked_agentic, "set_ai_status": status}):
                    stream: AsyncIterator[str] = (
                        resume_response._stream_ask_user_response(_pending(), _RESUME_BODY["answers"], _USER)
                        if resume else stream_response._stream_chat_response(
                            message="Halo", conversation=_CONVERSATION.copy(), user_name="Uji", file_refs=[],
                            file_context=None, current_user=_USER, temporary_file_paths=[],
                        )
                    )

                    async def consume() -> None:
                        async for _ in stream:
                            pass

                    task: asyncio.Task[None] = asyncio.create_task(consume())
                    try:
                        await _wait_event(entered)
                        started: float = time.monotonic()
                        task.cancel()
                        with self.assertRaises(asyncio.CancelledError):
                            await asyncio.wait_for(task, 0.8)
                        self.assertLess(time.monotonic() - started, 1.0)
                        await _wait_event(idle_started)
                        self.assertFalse(idle_finished.is_set())
                        self.assertNotIn(threading.get_ident(), idle_threads)
                        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local", trust_env=False) as client:
                            started = time.monotonic()
                            response: httpx.Response = await client.get("/health")
                            self.assertEqual(response.status_code, 200)
                            self.assertLess(time.monotonic() - started, 0.2)
                    finally:
                        release.set()
                        idle_release.set()
                        if not task.done():
                            task.cancel()
                        await asyncio.gather(task, return_exceptions=True)
                        await stream.aclose()
                        await _wait_event(closed)
                        await _wait_event(idle_finished)
                        await asyncio.to_thread(threads[0].join, 2.0)
                    self.assertFalse(threads[0].is_alive())


if __name__ == "__main__":
    unittest.main()
