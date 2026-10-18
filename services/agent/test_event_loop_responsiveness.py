"""Tes Phase 244: handler sinkron, responsivitas event loop, dan timeout Gemini.

Tanpa layanan eksternal. Server uji hanya memakai 127.0.0.1, lifespan dimatikan,
dependency autentikasi diganti, dan Gemini TTS dipatch dengan fungsi lambat lokal.
Jalankan: python -m unittest test_event_loop_responsiveness -v (dari Backend/ai).
"""

import http.client
import importlib.util
import inspect
import json
import os
import socket
import sys
import threading
import time
import unittest
from typing import Any, Callable
from unittest import mock

import uvicorn

_OFFLINE_ENV: dict[str, str] = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "127.0.0.1,localhost",
    "no_proxy": "127.0.0.1,localhost",
    "PYTHON_DOTENV_DISABLED": "1",
}
_fake_supabase: mock.Mock = mock.Mock()
_fake_supabase.table.side_effect = AssertionError("Query Supabase belum dipalsukan.")
_fake_supabase.rpc.side_effect = AssertionError("RPC Supabase belum dipalsukan.")
_fake_supabase.auth.get_user.side_effect = AssertionError("Validasi token belum dipalsukan.")
_fake_gemini: mock.Mock = mock.Mock()
_fake_gemini.models.generate_content.side_effect = AssertionError("Panggilan Gemini belum dipalsukan.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError(
    "Streaming Gemini belum dipalsukan."
)

# Config tidak membaca .env; konstruksi klien saat import juga dipalsukan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import auth
    import gemini_client
    import main
    from routers import chat_actions as action_routes
    from routers import reminders as reminder_routes
    import memory_routes
    from routers import tts as tts_routes


class SynchronousHandlerTests(unittest.TestCase):
    def test_dependencies_and_handlers_are_synchronous(self) -> None:
        targets: tuple[Callable[..., Any], ...] = (
            auth.get_current_user,
            tts_routes.text_to_speech,
            reminder_routes.quick_create_reminder,
            action_routes.chat_action_response,
            memory_routes.list_preferences,
            memory_routes.update_preference,
            memory_routes.delete_preference,
            memory_routes.undo_preference,
        )
        for target in targets:
            with self.subTest(target=f"{target.__module__}.{target.__name__}"):
                self.assertFalse(inspect.iscoroutinefunction(target))


class EventLoopResponsivenessTests(unittest.TestCase):
    @staticmethod
    def _request(
        port: int,
        method: str,
        path: str,
        body: bytes | None = None,
        timeout: float = 8.0,
    ) -> tuple[int, bytes]:
        # HTTPConnection langsung ke loopback tidak memakai proxy dari environment.
        connection: http.client.HTTPConnection = http.client.HTTPConnection(
            "127.0.0.1", port, timeout=timeout
        )
        try:
            connection.request(
                method,
                path,
                body=body,
                headers={"Content-Type": "application/json"} if body is not None else {},
            )
            response: http.client.HTTPResponse = connection.getresponse()
            return response.status, response.read()
        finally:
            connection.close()

    def test_health_is_responsive_while_tts_is_running(self) -> None:
        speech_started: threading.Event = threading.Event()
        speech_finished: threading.Event = threading.Event()
        request_finished: threading.Event = threading.Event()
        tts_results: list[tuple[int, bytes]] = []
        tts_errors: list[BaseException] = []
        server_errors: list[BaseException] = []
        audio_bytes: bytes = b"RIFFphase244-audio"

        def offline_user() -> dict[str, Any]:
            return {"user_id": "phase244-offline-user", "roles": []}

        def slow_generate_speech(text: str) -> bytes:
            speech_started.set()
            time.sleep(3.0)
            speech_finished.set()
            return audio_bytes

        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as local_socket:
            # Socket tetap dimiliki test sejak pemilihan port hingga server berhenti.
            local_socket.bind(("127.0.0.1", 0))
            port: int = local_socket.getsockname()[1]
            server: uvicorn.Server = uvicorn.Server(
                uvicorn.Config(
                    main.app,
                    host="127.0.0.1",
                    port=port,
                    lifespan="off",
                    log_level="warning",
                    access_log=False,
                    timeout_graceful_shutdown=2,
                )
            )

            def run_server() -> None:
                try:
                    server.run(sockets=[local_socket])
                except BaseException as exc:
                    server_errors.append(exc)

            def request_tts() -> None:
                try:
                    tts_results.append(
                        self._request(
                            port,
                            "POST",
                            "/api/tts",
                            json.dumps({"text": "Uji TTS lambat."}).encode("utf-8"),
                        )
                    )
                except BaseException as exc:
                    tts_errors.append(exc)
                finally:
                    request_finished.set()

            server_thread: threading.Thread = threading.Thread(
                target=run_server, daemon=True, name="phase244-server"
            )
            tts_thread: threading.Thread | None = None
            with (
                mock.patch.object(tts_routes, "generate_speech", side_effect=slow_generate_speech) as speech,
                # Phase 284 M2: TTS memakai kuota tts_calls; test ini mengukur event loop, bukan kuota.
                mock.patch.object(tts_routes, "check_and_increment", return_value=True),
                mock.patch.dict(
                    main.app.dependency_overrides, {auth.get_current_user: offline_user}
                ),
            ):
                server_thread.start()
                try:
                    startup_deadline: float = time.monotonic() + 5.0
                    while not server.started:
                        self.assertEqual(server_errors, [], "Server uji gagal dimulai.")
                        self.assertTrue(server_thread.is_alive(), "Thread server sudah berhenti.")
                        if time.monotonic() >= startup_deadline:
                            self.fail("Server uji tidak siap dalam 5 detik.")
                        time.sleep(0.01)

                    tts_thread = threading.Thread(
                        target=request_tts, daemon=True, name="phase244-tts-request"
                    )
                    tts_thread.start()
                    self.assertTrue(
                        speech_started.wait(timeout=3.0),
                        f"TTS tidak mencapai fungsi lambat: {tts_errors!r}",
                    )
                    time.sleep(0.5)
                    self.assertFalse(speech_finished.is_set(), "TTS selesai sebelum pengukuran.")
                    self.assertFalse(request_finished.is_set())

                    health_started: float = time.monotonic()
                    health_status, health_body = self._request(
                        port, "GET", "/health", timeout=4.0
                    )
                    health_elapsed: float = time.monotonic() - health_started

                    self.assertEqual(health_status, 200)
                    self.assertEqual(json.loads(health_body)["status"], "healthy")
                    self.assertLess(
                        health_elapsed,
                        1.0,
                        f"/health tertahan {health_elapsed:.3f} detik oleh TTS sinkron.",
                    )
                    self.assertFalse(
                        speech_finished.is_set(), "Pengukuran harus selesai saat TTS masih tidur."
                    )
                    self.assertFalse(request_finished.is_set())
                    print(f"[Phase 244] /health: {health_elapsed:.3f} s saat TTS masih berlangsung.")

                    tts_thread.join(timeout=9.0)
                    self.assertFalse(tts_thread.is_alive(), "Request TTS tidak berhenti.")
                    self.assertEqual(tts_errors, [])
                    self.assertEqual(tts_results, [(200, audio_bytes)])
                    speech.assert_called_once_with("Uji TTS lambat.")
                finally:
                    server.should_exit = True
                    if tts_thread is not None:
                        tts_thread.join(timeout=9.0)
                    server_thread.join(timeout=5.0)
                    if server_thread.is_alive():
                        server.force_exit = True
                        server_thread.join(timeout=2.0)
                    self.assertFalse(server_thread.is_alive(), "Server uji tidak berhenti.")
                    if tts_thread is not None:
                        self.assertFalse(tts_thread.is_alive(), "Thread request TTS tidak berhenti.")
                    self.assertEqual(server_errors, [])


class GeminiHttpTimeoutTests(unittest.TestCase):
    def test_build_client_uses_env_timeout_and_default_for_invalid_values(self) -> None:
        cases: tuple[tuple[str | None, int], ...] = (
            (None, 120000),
            ("45000", 45000),
            ("1", 1),
            ("bukan-angka", 120000),
            ("", 120000),
            ("0", 120000),
            ("-1", 120000),
            ("1.5", 120000),
        )
        for raw_value, expected_timeout in cases:
            with self.subTest(env_value=raw_value), mock.patch.dict(os.environ, {}, clear=False):
                if raw_value is None:
                    os.environ.pop("AI_GEMINI_HTTP_TIMEOUT_MS", None)
                else:
                    os.environ["AI_GEMINI_HTTP_TIMEOUT_MS"] = raw_value

                # Muat modul sementara agar konstanta membaca env ulang tanpa mengubah
                # client maupun fungsi yang telah diimpor oleh main atau test lain.
                module_name: str = "_phase244_gemini_client"
                spec = importlib.util.spec_from_file_location(module_name, gemini_client.__file__)
                self.assertIsNotNone(spec)
                assert spec is not None
                self.assertIsNotNone(spec.loader)
                assert spec.loader is not None
                isolated_module = importlib.util.module_from_spec(spec)
                with (
                    mock.patch.dict(sys.modules, {module_name: isolated_module}),
                    mock.patch.object(
                        gemini_client.genai, "Client", return_value=mock.sentinel.gemini_client
                    ) as constructor,
                ):
                    spec.loader.exec_module(isolated_module)
                    self.assertEqual(isolated_module.AI_GEMINI_HTTP_TIMEOUT_MS, expected_timeout)
                    self.assertIs(isolated_module.client, mock.sentinel.gemini_client)
                    constructor.assert_called_once_with(
                        api_key=gemini_client.GEMINI_API_KEY,
                        http_options={"timeout": expected_timeout},
                    )

                    constructor.reset_mock()
                    self.assertIs(isolated_module.build_client(), mock.sentinel.gemini_client)
                    constructor.assert_called_once_with(
                        api_key=gemini_client.GEMINI_API_KEY,
                        http_options={"timeout": expected_timeout},
                    )


if __name__ == "__main__":
    unittest.main()
