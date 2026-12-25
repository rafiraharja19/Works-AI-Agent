"""Proses latar untuk ``run_shell background=true`` dan tool ``process_manage`` (Fase 15.1-h), serta agent eksternal (15.13-d).

Batas PLAN 3.4: maks 4 proses ``shell`` dan 1 proses ``agent`` bersamaan, buffer keluaran 1 MB per proses (yang lama dibuang, jumlahnya
dihitung di ``dropped``). Hanya executor ``host``. Stderr digabung ke stdout. Proses yang selesai sendiri membuat notifikasi (history + desktop)
TANPA teks perintah (bisa memuat rahasia atau prompt); ``stop_all`` dipanggil saat aplikasi berhenti supaya tidak ada proses yatim.

Mode ``argv`` menjalankan program langsung tanpa shell (argumen tidak pernah ditafsirkan), dengan prompt lewat stdin. PID + waktu mulai tiap
proses dicatat di ``background_pids.json`` supaya ``reap_orphans`` bisa membunuh sisa proses setelah backend mati mendadak.
"""

import itertools
import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

import executor as executor_module
import run_context
import run_status

logger = logging.getLogger(__name__)

MAX_CONCURRENT = 4
KIND_LIMITS = {"shell": MAX_CONCURRENT, "agent": 1}
BUFFER_BYTES = 1024 * 1024
PUMP_GRACE_SECONDS = 2.0  # waktu pembaca keluaran mengosongkan sisa pipa setelah proses utama selesai (21.6-11, H-42)
MAX_WAIT_SECONDS = 60.0
NOTIFY_CHANNELS = ("history", "desktop")
PID_FILE = "background_pids.json"
LABEL_CHARS = 40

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

        from ctypes import wintypes

        kernel = ctypes.WinDLL("kernel32")
        kernel.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]  # tanpa ini handle 64-bit terpotong menjadi int 32-bit (21.6-11, H-43)
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        if terminate:
            kernel.TerminateJobObject(job, 1)
        kernel.CloseHandle(job)
    except Exception:  # noqa: BLE001
        pass
def kill_tree(process: subprocess.Popen, job: Any = None, wait: float = executor_module.KILL_WAIT_SECONDS, *, drain: bool = True) -> tuple[bytes, bytes]:
    """Matikan pohon proses dalam ``wait`` detik dan kembalikan sisa (stdout, stderr). Dipakai Stop (14c-1) dan proses CLI (23-a).

    ``drain=False``: pipa dibaca thread pembaca milik pemanggil (14c-2); hanya mematikan dan menunggu proses, tanpa menyentuh pipa (kembalian kosong).

    Job Object (bila ada) mematikan seluruh keturunan, juga yang lahir setelah ``taskkill /T``; ``taskkill`` menjadi cadangan. Handle job
    ikut ditutup."""
    _close_job(job, terminate=True)
    executor_module._kill_tree(process)
    if not drain:
        try:
            process.wait(timeout=wait)
        except subprocess.TimeoutExpired:
            process.kill()
        return b"", b""
    try:
        return process.communicate(timeout=wait)
    except subprocess.TimeoutExpired:
        process.kill()  # keturunan masih memegang pipa: lepaskan pipa, jangan menunggu selamanya
        for pipe in (process.stdout, process.stderr):
            try:
                pipe.close()  # type: ignore[union-attr]
            except (OSError, ValueError, AttributeError):
                pass
        return b"", b""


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
    finalized: bool = False
    done: threading.Event = field(default_factory=threading.Event)
    guard: threading.Lock = field(default_factory=threading.Lock)
    job: Any = None
    secret_values: list = field(default_factory=list)  # nilai yang harus disensor dari keluaran
    kind: str = "shell"
    label: str = ""  # pengenal singkat untuk notifikasi; bukan perintah lengkap
    conversation_id: Optional[str] = None  # pemilik (21.6-3, B-F5); None = terlihat oleh semua percakapan
    full_access: bool = False  # dimulai saat Full access berlaku: ikut dihentikan Hard Stop, walau modenya sesudah itu diturunkan
    hard_stopped: bool = False

    def view(self) -> dict[str, Any]:
        return {"id": self.id, "command": self.command[:200], "cwd": self.cwd, "status": self.status, "exit_code": self.exit_code, "started_at": self.started_at, "finished_at": self.finished_at}


class TooManyProcesses(RuntimeError):
    pass


def _notify(info: ProcInfo) -> None:
    if info.kind == "agent":  # run agent coding punya notifikasi sendiri yang memuat ringkasannya (tools_coding_agent)
        return
    from store import jobs

    event = "completed" if info.exit_code == 0 else "failed"
    title = f"Background process {'finished' if info.exit_code == 0 else 'failed'}"
    body = f"{info.id}: {info.label} (exit {info.exit_code})"  # sengaja tanpa perintah: bisa memuat rahasia atau prompt
    for channel in NOTIFY_CHANNELS:
        try:
            jobs.add_notification(channel, event, title, body, dedupe_key=run_status.dedupe_key("process", f"{info.id}@{int(info.started_at)}", event), conversation_id=info.conversation_id)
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
    _finish(info)


def _watch(info: ProcInfo, pump: threading.Thread) -> None:
    """Proses utama yang sudah selesai menutup catatannya walau keturunannya masih memegang pipa keluaran (21.6-11, H-42)."""
    info.process.wait()
    pump.join(PUMP_GRACE_SECONDS)  # beri pembaca waktu mengosongkan sisa keluaran
    _finish(info)


def _finish(info: ProcInfo) -> None:
    code = info.process.wait()
    with info.guard:
        if info.finalized:
            return
        info.finalized = True
        info.exit_code = code
        info.finished_at = time.time()
        stopped = info.stopping
        job, info.job = info.job, None
        info.status = "stopped" if stopped else "exited"
    _close_job(job, terminate=False)  # melepas handle; sisa keturunan ikut berakhir
    _unregister_pid(info.process.pid)
    info.done.set()
    if not stopped:
        _notify(info)


def _running(kind: str = "shell") -> int:
    return sum(1 for item in _processes.values() if item.status == "running" and item.kind == kind)


def _label_for(command: str) -> str:
    """Nama program dari perintah (tanpa argumen): cukup untuk dikenali di notifikasi dan tidak membawa rahasia."""
    from secret_redaction import redact_secrets

    for token in command.replace("\\", "/").split():
        token = token.strip("&'\"")
        if token:
            name = redact_secrets(token.rsplit("/", 1)[-1])
            # Hanya nama program; token pertama seperti ``API_KEY=abc`` atau ``$env:X='abc';`` bisa memuat rahasia pendek.
            return name[:LABEL_CHARS] if re.fullmatch(r"[\w.\-]+", name) else "command"
    return "command"


def _feed_stdin(process: subprocess.Popen, text: str) -> None:
    try:
        process.stdin.write(text.encode("utf-8"))  # type: ignore[union-attr]
    except (OSError, ValueError):
        pass  # proses sudah berhenti membaca
    finally:
        try:
            process.stdin.close()  # type: ignore[union-attr]
        except (OSError, ValueError):
            pass


def start(
    command: str,
    cwd: Path,
    env: Optional[dict[str, str]] = None,
    *,
    argv: Optional[list[str]] = None,
    stdin_text: Optional[str] = None,
    kind: str = "shell",
    label: Optional[str] = None,
) -> ProcInfo:
    """Mulai proses latar. ``TooManyProcesses`` bila batas jenisnya (``KIND_LIMITS``) penuh; ``OSError`` bila gagal dimulai.

    ``argv`` menjalankan program langsung tanpa shell (``command`` hanya label tampilan, tidak pernah dieksekusi). ``stdin_text`` dikirim lewat
    stdin (prompt tidak masuk argumen proses)."""
    if kind not in KIND_LIMITS:
        raise ValueError(f"unknown process kind: {kind}")
    if argv is not None and (not argv or not all(isinstance(part, str) and part and "\x00" not in part for part in argv)):
        raise ValueError("argv must be a non-empty list of non-empty strings")
    import work_mode  # impor lokal: work_mode menarik bot_policy dan store

    full_access = work_mode.full_access_active()  # jawaban yang sama dengan gerbang persetujuan
    with _lock:
        if _running(kind) >= KIND_LIMITS[kind]:
            raise TooManyProcesses(f"At most {KIND_LIMITS[kind]} background {kind} processes can run at once. Stop one first.")
        flags = (subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW) if sys.platform == "win32" else 0
        process = subprocess.Popen(
            list(argv) if argv is not None else executor_module._shell_argv(command),
            cwd=str(cwd),
            env=executor_module.minimal_env(env),
            stdin=subprocess.PIPE if stdin_text is not None else subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            creationflags=flags,
        )
        shown = (label or (argv[0].replace("\\", "/").rsplit("/", 1)[-1] if argv is not None else _label_for(command)))[:LABEL_CHARS]  # jalur dengan spasi tetap utuh
        info = ProcInfo(
            id=f"p{next(_counter)}", command=shown if argv is not None else command, cwd=str(cwd), process=process, job=_make_job(process),
            secret_values=list((env or {}).values()), kind=kind, label=shown, conversation_id=run_context.current().conversation_id, full_access=full_access,
        )
        _processes[info.id] = info
        _register_pid(process.pid, info.label)
    if stdin_text is not None:
        threading.Thread(target=_feed_stdin, args=(process, stdin_text), name=f"stdin-{info.id}", daemon=True).start()
    pump = threading.Thread(target=_pump, args=(info,), name=f"process-{info.id}", daemon=True)
    pump.start()
    threading.Thread(target=_watch, args=(info, pump), name=f"process-watch-{info.id}", daemon=True).start()
    brake = run_context.current().hard_stop
    if full_access and brake is not None and brake.is_set():  # Hard Stop ditekan selagi proses ini dimulai (penanda dipasang sebelum sapuan)
        _hard_stop(info)
    return info


# --- catatan PID dan proses yatim ----------------------------------------------------------------------------------


def _pid_path() -> Path:
    from store import db

    return db.data_dir() / PID_FILE


def _started_at(pid: int) -> Optional[float]:
    """Waktu pembuatan proses (epoch, detik) atau None. Hanya Windows; dipakai untuk memastikan PID belum dipakai ulang proses lain."""
    if sys.platform != "win32":
        return None
    try:
        import ctypes
        from ctypes import wintypes

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        handle = kernel.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            return None
        try:
            created, exited, kernel_time, user_time = (wintypes.FILETIME() for _ in range(4))
            if not kernel.GetProcessTimes(handle, ctypes.byref(created), ctypes.byref(exited), ctypes.byref(kernel_time), ctypes.byref(user_time)):
                return None
            return ((created.dwHighDateTime << 32) | created.dwLowDateTime) / 1e7 - 11644473600
        finally:
            kernel.CloseHandle(handle)
    except Exception:  # noqa: BLE001
        return None


def _read_pids() -> list[dict[str, Any]]:
    try:
        data = json.loads(_pid_path().read_text(encoding="utf-8"))
        return [item for item in data if isinstance(item, dict) and isinstance(item.get("pid"), int)] if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def _write_pids(items: list[dict[str, Any]]) -> None:
    try:
        path = _pid_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(items), encoding="utf-8")
        os.replace(temporary, path)
    except OSError as exc:
        logger.warning("catatan PID proses latar gagal ditulis: %s", type(exc).__name__)


def _register_pid(pid: int, label: str) -> None:
    items = [item for item in _read_pids() if item["pid"] != pid]
    items.append({"pid": pid, "started_at": _started_at(pid) or time.time(), "label": label})
    _write_pids(items)


def _unregister_pid(pid: int) -> None:
    with _lock:
        items = _read_pids()
        remaining = [item for item in items if item["pid"] != pid]
        if len(remaining) != len(items):
            _write_pids(remaining)


def reap_orphans() -> int:
    """Saat backend start: bunuh proses latar dari proses backend sebelumnya yang masih hidup. PID hanya dibunuh bila waktu pembuatannya
    cocok dengan catatan (PID bisa dipakai ulang oleh proses lain). Mengembalikan jumlah yang dibunuh."""
    killed = 0
    survivors: list[dict[str, Any]] = []
    for item in _read_pids():
        created = _started_at(item["pid"])
        if created is not None and abs(created - float(item.get("started_at", 0))) < 2.0:
            try:
                done = subprocess.run(["taskkill", "/PID", str(item["pid"]), "/T", "/F"], capture_output=True, timeout=15, creationflags=subprocess.CREATE_NO_WINDOW)  # type: ignore[attr-defined]
            except (OSError, subprocess.SubprocessError):
                survivors.append(item)
                continue
            if done.returncode == 0:
                killed += 1
            elif done.returncode != 128:  # 128 = proses sudah tidak ada; selain itu gagal dibunuh dan dicatat lagi untuk dicoba pada start berikutnya (H-44)
                survivors.append(item)
    if _pid_path().exists() or survivors:
        _write_pids(survivors)
    return killed


def get(process_id: str) -> Optional[ProcInfo]:
    return _processes.get(process_id)


def visible_to(info: ProcInfo, conversation_id: Optional[str]) -> bool:
    """Proses milik percakapan lain tidak terlihat (B-F5); proses tanpa pemilik terlihat oleh semua."""
    return not info.conversation_id or info.conversation_id == conversation_id


def list_processes(conversation_id: Optional[str] = None, *, scoped: bool = False) -> list[dict[str, Any]]:
    """Semua proses; ``scoped`` (atau ``conversation_id`` diberikan) membatasi ke milik percakapan itu dan proses tanpa pemilik."""
    items = list(_processes.values())
    if scoped or conversation_id:
        items = [item for item in items if visible_to(item, conversation_id)]
    return [item.view() for item in items]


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
        job, info.job = info.job, None  # ditukar di bawah guard: pembaca tidak menutup handle yang sama lagi (H-43)
    if job:
        _close_job(job, terminate=True)
    executor_module._kill_tree(info.process)
    if not info.done.wait(10):
        info.process.kill()
        info.done.wait(5)


def _hard_stop(info: ProcInfo) -> None:
    if info.done.is_set():
        return
    info.hard_stopped = True  # sebelum dibunuh: pengawas agent coding mencatatnya sebagai dibatalkan, bukan gagal
    try:
        stop(info)
    except Exception as exc:  # noqa: BLE001 - satu proses gagal tidak boleh menahan yang lain
        logger.warning("Hard Stop gagal menghentikan proses %s: %s", info.id, type(exc).__name__)


def stop_full_access() -> None:
    """Hard Stop (31d): hentikan proses lepas yang dimulai saat Full access beserta pohon anaknya. Proses dari mode lain lanjut (K-14)."""
    with _lock:
        targets = [item for item in _processes.values() if item.full_access]
    for item in targets:
        _hard_stop(item)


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
