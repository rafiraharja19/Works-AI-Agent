"""Worker supervisor sebagai PROSES TERPISAH (Fase 12, D10).

Sebelumnya worker (pemeriksa permintaan skill dari agent: gerbang, penilai Claude, fixer) berjalan sebagai task di proses backend yang sama dengan
agent dan kunci API-nya. Sekarang backend memulai `python -m supervisor.process` sebagai anak yang:

* berbagi database SQLite (mode WAL) tetapi TIDAK mewarisi kunci penyedia atau token sesi backend: lingkungannya daftar putih (`child_env`);
  token penilai dibaca anak sendiri dari `secret_store`;
* mati bersama backend (`WORKS_PARENT_PID` -> `parent_watch`) dan dihentikan oleh `stop()`;
* dinyalakan ulang bila mati (jeda bertahap; menyerah setelah beberapa kegagalan beruntun yang cepat).

Mode: `WORKS_SUPERVISOR_MODE=process` (bawaan) atau `inline` (worker lama di proses backend). Database `:memory:` (test) selalu inline karena tidak bisa
dibagi antar proses. Rute pemilik (persetujuan, status) tetap di backend; hanya pekerjaan latar berat yang dipindahkan.
"""

from __future__ import annotations

import asyncio
import logging
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Callable, Mapping, Optional

from store import db

logger = logging.getLogger(__name__)

ENV_MODE = "WORKS_SUPERVISOR_MODE"
AGENT_DIR = Path(__file__).resolve().parents[1]
WAKE_FILE = "supervisor.wake"
LOG_FILE = "supervisor.log"
MAX_LOG_BYTES = 2_000_000

CHECK_SECONDS = 2.0
STABLE_SECONDS = 30.0  # hidup selama ini = dianggap sehat; mati lebih cepat = kegagalan beruntun
GIVE_UP_AFTER = 5
BACKOFF_SECONDS = (2.0, 5.0, 15.0, 30.0, 60.0)

# Hanya ini (dan semua `WORKS_*` kecuali token sesi) yang diteruskan ke anak: tanpa GEMINI_/GROQ_/TAVILY_/ANTHROPIC_ dan sebangsanya.
ALLOWED_ENV = frozenset(
    name.upper()
    for name in (
        "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "COMSPEC", "TEMP", "TMP", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOME", "HOMEDRIVE", "HOMEPATH",
        "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "COMMONPROGRAMFILES", "USERNAME", "COMPUTERNAME", "OS", "PROCESSOR_ARCHITECTURE",
        "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG", "PYTHONUTF8", "PYTHONIOENCODING", "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE",
    )
)
DENIED_WORKS = frozenset({"WORKS_API_TOKEN"})  # token sesi backend tidak diperlukan anak


def process_mode() -> bool:
    """True bila worker harus berjalan sebagai proses anak."""
    if (os.getenv(ENV_MODE) or "process").strip().lower() == "inline":
        return False
    return db.db_path() != db.MEMORY


def wake_path() -> Path:
    return db.data_dir() / WAKE_FILE


def child_env(base: Mapping[str, str], parent_pid: int) -> dict[str, str]:
    env = {name: value for name, value in base.items() if name.upper() in ALLOWED_ENV or (name.upper().startswith("WORKS_") and name.upper() not in DENIED_WORKS)}
    env["WORKS_PARENT_PID"] = str(parent_pid)
    env["PYTHONUNBUFFERED"] = "1"
    env["PYTHONUTF8"] = "1"
    return env


def _log_handle() -> Any:
    path = db.data_dir() / LOG_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        if path.exists() and path.stat().st_size > MAX_LOG_BYTES:
            path.replace(path.with_suffix(".log.1"))
    except OSError:
        pass
    return open(path, "ab")


def spawn_child() -> "subprocess.Popen[bytes]":
    log = _log_handle()
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
    try:
        return subprocess.Popen(
            [sys.executable, "-m", "supervisor.process"],
            cwd=str(AGENT_DIR),
            env=child_env(os.environ, os.getpid()),
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            creationflags=flags,
        )
    finally:
        log.close()  # anak memegang salinannya sendiri


class WorkerHost:
    def __init__(
        self,
        spawn: Callable[[], Any] = spawn_child,
        sleep: Callable[[float], Any] = asyncio.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._spawn = spawn
        self._sleep = sleep
        self._clock = clock
        self._task: Optional[asyncio.Task] = None
        self._proc: Any = None
        self.restarts = 0
        self.failed = False

    def start(self) -> None:
        loop = asyncio.get_running_loop()
        if self._task is not None and (self._task.done() or self._task.get_loop() is not loop):
            self._task = None
        if self._task is None:
            self.failed = False
            self._task = loop.create_task(self._run())

    async def stop(self) -> None:
        task, self._task = self._task, None
        if task is not None and task.get_loop() is asyncio.get_running_loop():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        await asyncio.to_thread(self._terminate)

    def _terminate(self) -> None:
        proc, self._proc = self._proc, None
        if proc is None or proc.poll() is not None:
            return
        try:
            proc.terminate()
            proc.wait(timeout=10)
        except Exception:  # noqa: BLE001
            try:
                proc.kill()
            except Exception:  # noqa: BLE001
                pass

    def nudge(self) -> None:
        """Minta anak memeriksa antrean sekarang (tanpa menunggu giliran polling)."""
        path = wake_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(str(time.time()), encoding="utf-8")

    def status(self) -> dict[str, Any]:
        proc = self._proc
        running = proc is not None and proc.poll() is None
        return {"mode": "process", "running": running, "pid": getattr(proc, "pid", None) if running else None, "restarts": self.restarts, "failed": self.failed}

    async def _run(self) -> None:
        failures = 0
        while True:
            try:
                self._proc = await asyncio.to_thread(self._spawn)
            except Exception as exc:  # noqa: BLE001
                logger.warning("worker supervisor tidak bisa dimulai: %s", type(exc).__name__)
                self._proc = None
                failures += 1
                started = self._clock()
            else:
                started = self._clock()
                while self._proc.poll() is None:
                    await self._sleep(CHECK_SECONDS)
                failures = 0 if self._clock() - started >= STABLE_SECONDS else failures + 1
            self.restarts += 1
            if failures >= GIVE_UP_AFTER:
                self.failed = True
                logger.error("worker supervisor berhenti berulang kali: tidak dinyalakan lagi sampai aplikasi dimulai ulang")
                return
            await self._sleep(BACKOFF_SECONDS[min(failures, len(BACKOFF_SECONDS) - 1)])
