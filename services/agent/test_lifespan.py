"""Uji lifecycle penyapu dengan klien palsu, tanpa .env atau layanan nyata."""

from __future__ import annotations

import asyncio
import ast
import os
import unittest
from collections.abc import AsyncIterator, Callable, Coroutine
from contextlib import asynccontextmanager
from itertools import product
from pathlib import Path
from typing import Any
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient


_OFFLINE_ENV: dict[str, str] = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "",
    "PYTHONDONTWRITEBYTECODE": "1",
    "PYTHON_DOTENV_DISABLED": "1",
    "AI_STATUS_SWEEP_ENABLED": "false",
}
_SWEEPER_NAMES: tuple[str] = ("ai_status_sweeper",)
_SWEEPER_ENV_NAMES: tuple[str] = ("AI_STATUS_SWEEP_ENABLED",)
_COMMIT: str = "phase-252-offline-commit"
_fake_gemini: mock.Mock = mock.Mock(name="gemini_lifespan_offline")
_fake_gemini.models.generate_content.side_effect = AssertionError("Uji lifespan tidak boleh memanggil Gemini.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError("Uji lifespan tidak boleh memakai stream Gemini.")

# Patch hanya berlangsung selama impor, sehingga tidak mengganti modul global.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main


class LifespanTests(unittest.TestCase):
    def _verify_lifecycle(self, enabled: tuple[bool]) -> list[asyncio.Task[None]]:
        started: dict[str, asyncio.Task[None]] = {}
        finalized: set[str] = set()
        all_cancelled_before_cleanup: dict[str, bool] = {}
        pending_after_shutdown: set[asyncio.Task[Any]] = set()
        states_after_shutdown: list[tuple[bool, bool]] = []
        loop_running_after_shutdown: bool = False
        real_lifespan: Callable[..., Any] = main.app.router.lifespan_context
        expected: set[str] = {
            name for name, active in zip(_SWEEPER_NAMES, enabled) if active
        }
        environment: dict[str, str] = {
            **_OFFLINE_ENV,
            **{
                name: "true" if active else "false"
                for name, active in zip(_SWEEPER_ENV_NAMES, enabled)
            },
            "GIT_COMMIT": _COMMIT,
        }

        def loop_for(name: str) -> Callable[[], Coroutine[Any, Any, None]]:
            async def fake_loop() -> None:
                task: asyncio.Task[None] | None = asyncio.current_task()
                if task is None:
                    raise AssertionError("Penyapu harus berjalan sebagai task.")
                if name in started:
                    raise AssertionError("Penyapu yang sama dimulai lebih dari sekali.")
                started[name] = task
                try:
                    await asyncio.Event().wait()
                except asyncio.CancelledError:
                    # Pemeriksaan ini gagal jika shutdown melakukan cancel/await satu per satu.
                    all_cancelled_before_cleanup[name] = all(
                        peer.cancelling() > 0 for peer in started.values()
                    )
                    raise
                finally:
                    # Cleanup async harus selesai sebelum lifespan mengembalikan shutdown.
                    await asyncio.sleep(0)
                    finalized.add(name)

            return fake_loop

        @asynccontextmanager
        async def observed_lifespan(app: FastAPI) -> AsyncIterator[Any]:
            nonlocal loop_running_after_shutdown
            async with real_lifespan(app) as state:
                # Beri task startup kesempatan masuk ke loop palsunya.
                await asyncio.sleep(0)
                yield state
            # Ambil bukti sebelum portal TestClient menghentikan loop dan task sisanya.
            loop_running_after_shutdown = asyncio.get_running_loop().is_running()
            pending_after_shutdown.update(set(started.values()) & asyncio.all_tasks())
            states_after_shutdown.extend(
                (task.done(), task.cancelled()) for task in app.state.sweeper_tasks
            )

        with (
            mock.patch.dict(os.environ, environment),
            mock.patch.object(main, "stale_sweeper_loop", new=loop_for(_SWEEPER_NAMES[0])),
            mock.patch.object(main.app.router, "lifespan_context", new=observed_lifespan),
        ):
            with TestClient(main.app) as client:
                response = client.get("/health")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["status"], "healthy")
                self.assertEqual(response.json()["build"]["commit"], _COMMIT)
                self.assertEqual(set(started), expected)
                tasks: list[asyncio.Task[None]] = list(main.app.state.sweeper_tasks)
                self.assertEqual(len(tasks), len(expected))
                self.assertEqual(set(tasks), set(started.values()))
                for name in _SWEEPER_NAMES:
                    task = getattr(main.app.state, name)
                    if name in expected:
                        self.assertIs(task, started[name])
                        self.assertFalse(task.done())
                    else:
                        self.assertIsNone(task)

            self.assertTrue(loop_running_after_shutdown)
            self.assertEqual(pending_after_shutdown, set())
            self.assertEqual(states_after_shutdown, [(True, True)] * len(expected))
            self.assertEqual(finalized, expected)
            self.assertEqual(all_cancelled_before_cleanup, {name: True for name in expected})
            self.assertTrue(all(task.done() and task.cancelled() for task in tasks))

        return tasks

    def test_semua_kombinasi_sakelar_dan_shutdown_tanpa_task_tertinggal(self) -> None:
        for enabled in product((False, True), repeat=1):
            with self.subTest(enabled=enabled):
                self._verify_lifecycle(enabled)

    def test_restart_memakai_sakelar_baru_dan_tidak_menyimpan_task_lama(self) -> None:
        previous: list[asyncio.Task[None]] = self._verify_lifecycle((True,))
        current: list[asyncio.Task[None]] = self._verify_lifecycle((False,))
        self.assertTrue(set(previous).isdisjoint(current))
        self.assertTrue(all(task.done() and task.cancelled() for task in previous))

    def test_main_host_port_dan_reload_hanya_untuk_env_satu(self) -> None:
        # Jalankan hanya blok entrypoint dengan Uvicorn palsu, tanpa memuat ulang aplikasi.
        source: ast.Module = ast.parse(Path(main.__file__).read_text(encoding="utf-8"))
        entrypoint: ast.stmt = source.body[-1]
        self.assertIsInstance(entrypoint, ast.If)
        code = compile(ast.Module(body=[entrypoint], type_ignores=[]), main.__file__, "exec")
        namespace = {
            "__name__": "__main__",
            "os": os,
            "app": main.app,
            "configured_token": main.configured_token,
            "local_access_disabled": main.local_access_disabled,
        }
        token = {"WORKS_API_TOKEN": "t"}
        # Host selalu loopback: HOST dan RENDER tidak lagi berpengaruh.
        cases: tuple[tuple[dict[str, str], int, bool], ...] = (
            ({}, 8000, False),
            ({"HOST": "0.0.0.0", "PORT": "9012", "UVICORN_RELOAD": "1"}, 9012, True),
            ({"RENDER": "true"}, 8000, False),
            ({"UVICORN_RELOAD": "true"}, 8000, False),
            ({"UVICORN_RELOAD": " 1 "}, 8000, False),
        )
        for environment, port, reload in cases:
            with self.subTest(environment=environment), mock.patch.dict(
                os.environ, {**_OFFLINE_ENV, **token, **environment}, clear=True
            ), mock.patch("uvicorn.run") as run:
                exec(code, dict(namespace))
                # Objek app langsung (main.py tidak dimuat dua kali); string impor hanya bila reload (21.7-6, G-24).
                run.assert_called_once_with("main:app" if reload else main.app, host="127.0.0.1", port=port, reload=reload)

    def test_main_menolak_berjalan_tanpa_token(self) -> None:
        source: ast.Module = ast.parse(Path(main.__file__).read_text(encoding="utf-8"))
        code = compile(ast.Module(body=[source.body[-1]], type_ignores=[]), main.__file__, "exec")
        namespace = {
            "__name__": "__main__",
            "os": os,
            "configured_token": main.configured_token,
            "local_access_disabled": main.local_access_disabled,
        }
        with mock.patch.dict(os.environ, dict(_OFFLINE_ENV), clear=True), mock.patch("uvicorn.run") as run:
            with self.assertRaises(SystemExit):
                exec(code, namespace)
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
