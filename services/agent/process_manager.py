"""Proses latar untuk ``run_shell background=true`` dan tool ``process_manage`` (Fase 15.1-h).

Batas PLAN 3.4: maks 4 proses bersamaan, buffer keluaran 1 MB per proses (yang lama dibuang, jumlahnya dihitung di ``dropped``).
Hanya executor ``host``. Stderr digabung ke stdout. Proses yang selesai sendiri membuat notifikasi (history + desktop);
``stop_all`` dipanggil saat aplikasi berhenti supaya tidak ada proses yatim.
"""

import itertools
import logging
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

import executor as executor_module

logger = logging.getLogger(__name__)

MAX_CONCURRENT = 4
BUFFER_BYTES = 1024 * 1024
MAX_WAIT_SECONDS = 60.0
NOTIFY_CHANNELS = ("history", "desktop")

_lock = threading.Lock()


def _make_job(process: subprocess.Popen) -> Any:
    """Windows: Job Object dengan KILL_ON_JOB_CLOSE. Mematikan job = mematikan seluruh keturunan, juga yang baru lahir setelah ``taskkill /T``."""
    if sys.platform != "win32":
        return None
    try:
        import ctypes
        from ctypes import wintypes

        class Basic(ctypes.Structure):
            _fields_ = [("PerProcessUserTimeLimit", ctypes.c_int64), ("PerJobUserTimeLimit", ctypes.c_int64), ("LimitFlags", wintypes.DWORD),
                        ("MinimumWorkingSetSize", ctypes.c_size_t), ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", wintypes.DWORD),
                        ("Affinity", ctypes.c_size_t), ("PriorityClass", wintypes.DWORD), ("SchedulingClass", wintypes.DWORD)]

        class IoCounters(ctypes.Structure):
            _fields_ = [(name, ctypes.c_uint64) for name in ("a", "b", "c", "d", "e", "f")]

        class Extended(ctypes.Structure):
            _fields_ = [("BasicLimitInformation", Basic), ("IoInfo", IoCounters), ("ProcessMemoryLimit", ctypes.c_size_t), ("JobMemoryLimit", ctypes.c_size_t),
                        ("PeakProcessMemoryUsed", ctypes.c_size_t), ("PeakJobMemoryUsed", ctypes.c_size_t)]

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.CreateJobObjectW.restype = wintypes.HANDLE
        kernel.CreateJobObjectW.argtypes = [wintypes.LPVOID, wintypes.LPCWSTR]
        kernel.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, wintypes.LPVOID, wintypes.DWORD]
        kernel.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        job = kernel.CreateJobObjectW(None, None)
        if not job:
            return None
        limits = Extended()
        limits.BasicLimitInformation.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not kernel.SetInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits)) or not kernel.AssignProcessToJobObject(job, int(process._handle)):
            kernel.CloseHandle(job)
            return None
        return job
    except Exception:  # noqa: BLE001 - cadangan: taskkill /T
        return None


def _close_job(job: Any, terminate: bool) -> None:
    if not job:
        return
    try:
        import ctypes

        kernel = ctypes.WinDLL("kernel32")
        if terminate:
            kernel.TerminateJobObject(job, 1)
        kernel.CloseHandle(job)
    except Exception:  # noqa: BLE001
        pass
_processes: dict[str, "ProcInfo"] = {}
_counter = itertools.count(1)


@dataclass
class ProcInfo:
    id: str
    command: str
    cwd: str
    process: subprocess.Popen
    started_at: float = field(default_factory=time.time)
    buffer: bytearray = field(default_factory=bytearray)
    dropped: int = 0
    status: str = "running"  # running | exited | stopped
    exit_code: Optional[int] = None
    finished_at: Optional[float] = None
    stopping: bool = False
    done: threading.Event = field(default_factory=threading.Event)
    guard: threading.Lock = field(default_factory=threading.Lock)
    job: Any = None
    secret_values: list = field(default_factory=list)  # nilai yang harus disensor dari keluaran

    def view(self) -> dict[str, Any]:
        return {"id": self.id, "command": self.command[:200], "cwd": self.cwd, "status": self.status, "exit_code": self.exit_code, "started_at": self.started_at, "finished_at": self.finished_at}


class TooManyProcesses(RuntimeError):
    pass


def _notify(info: ProcInfo) -> None:
    from store import jobs

    event = "completed" if info.exit_code == 0 else "failed"
    title = f"Background process {'finished' if info.exit_code == 0 else 'failed'}"
    body = f"{info.id}: {info.command[:120]} (exit {info.exit_code})"
    for channel in NOTIFY_CHANNELS:
        try:
            jobs.add_notification(channel, event, title, body)
        except Exception as exc:  # noqa: BLE001 - notifikasi gagal tidak boleh menjatuhkan pembaca
            logger.warning("notifikasi proses latar gagal: %s", type(exc).__name__)


def _pump(info: ProcInfo) -> None:
    stream = info.process.stdout
    try:
        while stream is not None:
            chunk = stream.read1(65536) if hasattr(stream, "read1") else stream.read(65536)
            if not chunk:
                break
            with info.guard:
                info.buffer.extend(chunk)
                overflow = len(info.buffer) - BUFFER_BYTES
                if overflow > 0:
                    del info.buffer[:overflow]
                    info.dropped += overflow
    except (OSError, ValueError):
        pass
    code = info.process.wait()
    with info.guard:
        info.exit_code = code
        info.finished_at = time.time()
        stopped = info.stopping
        job, info.job = info.job, None
        info.status = "stopped" if stopped else "exited"
    _close_job(job, terminate=False)  # melepas handle; sisa keturunan ikut berakhir
    info.done.set()
    if not stopped:
        _notify(info)


def _running() -> int:
    return sum(1 for item in _processes.values() if item.status == "running")


def start(command: str, cwd: Path, env: Optional[dict[str, str]] = None) -> ProcInfo:
    """Mulai proses latar. ``TooManyProcesses`` bila sudah 4 berjalan; ``OSError`` bila gagal dimulai."""
    with _lock:
        if _running() >= MAX_CONCURRENT:
            raise TooManyProcesses(f"At most {MAX_CONCURRENT} background processes can run at once. Stop one first.")
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if sys.platform == "win32" else 0
        process = subprocess.Popen(
            executor_module._shell_argv(command),
            cwd=str(cwd),
            env=executor_module.minimal_env(env),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            creationflags=flags,
        )
        info = ProcInfo(id=f"p{next(_counter)}", command=command, cwd=str(cwd), process=process, job=_make_job(process), secret_values=list((env or {}).values()))
        _processes[info.id] = info
    threading.Thread(target=_pump, args=(info,), name=f"process-{info.id}", daemon=True).start()
    return info


def get(process_id: str) -> Optional[ProcInfo]:
    return _processes.get(process_id)


def list_processes() -> list[dict[str, Any]]:
    return [item.view() for item in list(_processes.values())]


def output(info: ProcInfo, max_chars: int = 65536) -> dict[str, Any]:
    with info.guard:
        data = bytes(info.buffer)
        dropped = info.dropped
    from secret_redaction import redact_values

    text = redact_values(data.decode("utf-8", errors="replace"), info.secret_values)
    clipped = len(text) > max_chars
    return {"output": text[-max_chars:] if clipped else text, "dropped_bytes": dropped, "view_truncated": clipped}


def wait(info: ProcInfo, timeout: Optional[float]) -> bool:
    try:
        seconds = min(max(float(timeout), 0.0), MAX_WAIT_SECONDS) if timeout is not None else 30.0
    except (TypeError, ValueError):
        seconds = 30.0
    return info.done.wait(seconds)


def stop(info: ProcInfo) -> None:
    """Hentikan pohon proses dan tunggu sampai benar-benar berakhir. Aman dipanggil berulang."""
    if info.done.is_set():
        return
    with info.guard:
        info.stopping = True
    if info.job:
        _close_job(info.job, terminate=True)
        info.job = None
    executor_module._kill_tree(info.process)
    if not info.done.wait(10):
        info.process.kill()
        info.done.wait(5)


def stop_all() -> None:
    for item in list(_processes.values()):
        try:
            stop(item)
        except Exception:  # noqa: BLE001 - best effort saat shutdown
            pass


def forget_finished(keep: int = 20) -> None:
    """Buang catatan proses selesai yang lama supaya daftar tidak tumbuh tanpa batas."""
    with _lock:
        finished = sorted((item for item in _processes.values() if item.status != "running"), key=lambda item: item.finished_at or 0)
        for item in finished[: max(0, len(finished) - keep)]:
            _processes.pop(item.id, None)


def reset() -> None:
    """Hentikan semua proses dan kosongkan daftar (shutdown dan test)."""
    stop_all()
    with _lock:
        _processes.clear()
