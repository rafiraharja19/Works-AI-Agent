"""Antarmuka eksekusi (``Executor``) dengan dua implementasi: host dan kontainer Docker (Fase 4).

* ``HostExecutor``: proses lokal dengan timeout, batas keluaran, environment minimal (tanpa kunci API), dan pembunuhan pohon
  proses saat timeout. Hanya dipakai setelah persetujuan pengguna dan di dalam folder yang diizinkan.
* ``DockerExecutor``: kontainer pakai-buang yang dikeraskan: tanpa jaringan (default), root filesystem read-only, non-root,
  semua capability dibuang, ``no-new-privileges``, batas CPU/memori/proses, workspace di-mount (read-only kecuali diminta), dan
  TIDAK PERNAH memakai ``--privileged`` atau me-mount socket Docker. ``hardening_problems`` memeriksa argv sebelum dijalankan.

Tool yang tidak tepercaya dan seluruh pipeline pengembangan mandiri (Fase 9) wajib lewat ``DockerExecutor``.
"""

from __future__ import annotations

import codecs
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional, Sequence

DEFAULT_TIMEOUT_SECONDS = 60.0
MAX_TIMEOUT_SECONDS = 600.0
MAX_OUTPUT_BYTES = 64 * 1024
CANCEL_POLL_SECONDS = 0.2  # jeda antar pemeriksaan cancel_event saat menunggu proses
KILL_WAIT_SECONDS = 5.0  # batas Stop sampai proses benar-benar mati (14c-1)
TRUNCATION_MARKER = "\n[... keluaran dipotong ...]"

# Variabel yang boleh diwariskan ke proses anak. Kunci API dan rahasia lain sengaja tidak ada.
SAFE_ENV_NAMES = ("PATH", "SystemRoot", "SYSTEMROOT", "COMSPEC", "PATHEXT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "USERPROFILE", "HOME", "OS", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS")


class ExecutorError(RuntimeError):
    """Executor tidak dapat dipakai (mis. Docker tidak berjalan)."""


@dataclass
class ExecResult:
    exit_code: Optional[int]
    stdout: str
    stderr: str
    timed_out: bool = False
    truncated: bool = False
    backend: str = "host"
    cancelled: bool = False  # Stop pengguna (14c-1): pohon proses dimatikan

    @property
    def ok(self) -> bool:
        return self.exit_code == 0 and not self.timed_out


def clamp_timeout(seconds: Optional[float]) -> float:
    try:
        value = float(seconds) if seconds is not None else DEFAULT_TIMEOUT_SECONDS
    except (TypeError, ValueError):
        value = DEFAULT_TIMEOUT_SECONDS
    if not math.isfinite(value):  # nan/inf lolos min/max dan menggantung atau gagal diam-diam (21.6-9, H-08)
        value = DEFAULT_TIMEOUT_SECONDS
    return min(max(value, 1.0), MAX_TIMEOUT_SECONDS)


def minimal_env(extra: Optional[dict[str, str]] = None) -> dict[str, str]:
    env = {name: os.environ[name] for name in SAFE_ENV_NAMES if name in os.environ}
    if extra:
        env.update(extra)
    return env


def _cap(data: bytes, limit: int) -> tuple[str, bool]:
    """Batasi keluaran dengan menyimpan kepala DAN ekor: baris ``HASIL:`` harness ada di ujung dan tidak boleh ikut terpotong (21.6-9, H-03)."""
    if len(data) <= limit:
        return data.decode("utf-8", errors="replace"), False
    head = limit // 2
    tail = max(limit - head - 1, 0)  # satu karakter untuk baris baru setelah penanda
    ending = data[len(data) - tail:] if tail else b""
    return data[:head].decode("utf-8", errors="replace") + TRUNCATION_MARKER + "\n" + ending.decode("utf-8", errors="replace"), True


class Executor(ABC):
    name = "executor"

    @abstractmethod
    def run(self, command: str, cwd: Path, *, timeout: Optional[float] = None, max_output: int = MAX_OUTPUT_BYTES, writable: bool = True, env: Optional[dict[str, str]] = None) -> ExecResult:
        """Jalankan perintah shell di ``cwd``. Tidak pernah melempar karena perintahnya gagal; hanya ``ExecutorError`` bila executor mati."""


# --- host ----------------------------------------------------------------------------------------------------------


def _shell_argv(command: str) -> list[str]:
    if sys.platform == "win32":
        # Teruskan kode keluar perintah native (PowerShell -Command hanya memberi 0/1) dan galat cmdlet.
        wrapped = command + "\n$__ok = $?; if ($LASTEXITCODE) { exit $LASTEXITCODE }; if (-not $__ok) { exit 1 }"
        return ["powershell", "-NoProfile", "-NonInteractive", "-Command", wrapped]
    return ["/bin/sh", "-c", command]


def _kill_tree(process: subprocess.Popen) -> None:
    try:
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True, timeout=10)
        else:
            process.kill()
    except Exception:  # noqa: BLE001 - best effort
        process.kill()


class HostExecutor(Executor):
    name = "host"

    def run(self, command: str, cwd: Path, *, timeout: Optional[float] = None, max_output: int = MAX_OUTPUT_BYTES, writable: bool = True, env: Optional[dict[str, str]] = None) -> ExecResult:
        limit = clamp_timeout(timeout)
        try:
            process = subprocess.Popen(
                _shell_argv(command),
                cwd=str(cwd),
                env=minimal_env(env),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
        except OSError as exc:
            return ExecResult(exit_code=None, stdout="", stderr=f"Gagal memulai proses: {type(exc).__name__}", backend=self.name)
        import process_manager  # impor lambat: process_manager mengimpor modul ini
        import run_context
        import tool_output

        # 14c-2: satu thread pembaca per stream; potongan digabung tiap 50 ms menjadi frame ``tool_output``. Hasil akhir tetap utuh lalu dibatasi ``_cap``.
        coalescer = tool_output.Coalescer(max_output)
        chunks: dict[str, list[bytes]] = {"stdout": [], "stderr": []}
        readers = [threading.Thread(target=_pump, args=(pipe, name, chunks[name], coalescer), daemon=True, name=f"exec-{name}") for name, pipe in (("stdout", process.stdout), ("stderr", process.stderr))]
        for reader in readers:
            reader.start()
        cancel = run_context.current().cancel_event
        deadline = time.monotonic() + limit
        timed_out = cancelled = False
        while process.poll() is None or any(reader.is_alive() for reader in readers):
            alive = [reader for reader in readers if reader.is_alive()]
            for reader in alive:
                reader.join(tool_output.FLUSH_SECONDS / len(alive))
            if not alive:  # pipa sudah tutup tetapi proses belum selesai
                time.sleep(tool_output.FLUSH_SECONDS)
            coalescer.flush()
            cancelled = cancel is not None and cancel.is_set()
            timed_out = not cancelled and time.monotonic() >= deadline
            if cancelled or timed_out:
                process_manager.kill_tree(process, drain=False)  # tanpa Job Object: sisa keturunan yang sengaja lepas setelah perintah selesai tetap hidup
                for reader in readers:
                    reader.join(KILL_WAIT_SECONDS)  # keturunan yang memegang pipa: thread pembaca ditinggalkan (daemon), pipa tidak ditutup paksa
                break
        coalescer.flush()
        stdout, cut_out = _cap(b"".join(chunks["stdout"]), max_output)
        stderr, cut_err = _cap(b"".join(chunks["stderr"]), max_output)
        return ExecResult(exit_code=None if (timed_out or cancelled) else process.returncode, stdout=stdout, stderr=stderr, timed_out=timed_out, truncated=cut_out or cut_err, backend=self.name, cancelled=cancelled)


def _pump(pipe, stream: str, sink: list[bytes], coalescer) -> None:
    """Baca satu pipa sampai EOF: simpan byte mentah untuk hasil akhir, dan teruskan teksnya ke ``coalescer``."""
    decoder = codecs.getincrementaldecoder("utf-8")("replace")  # karakter multibyte yang terbelah antar bacaan tidak rusak
    try:
        while data := pipe.read1(65536):
            sink.append(data)
            coalescer.add(stream, decoder.decode(data))
    except (OSError, ValueError):  # pipa ditutup saat dimatikan
        pass
    coalescer.add(stream, decoder.decode(b"", final=True))


# --- Docker --------------------------------------------------------------------------------------------------------

DEFAULT_IMAGE = "python:3.12-slim"
# Daftar putih citra (15.9-d). Citra lain ditolak: citra tak dikenal bisa membawa apa saja. Python/Bash memakai python:3.12-slim (Debian: ada sh dan bash,
# tanpa Node), skrip Node memakai node:22-slim. Menambah citra = mengubah daftar ini lewat tinjauan kode, bukan lewat data katalog.
ALLOWED_IMAGES = ("python:3.12-slim", "node:22-slim")
TOOL_NETWORK_PREFIX = "works-tool-"
EXTRA_MOUNT_ROOT = "/mnt/"
FORBIDDEN_DOCKER_ARGS = ("--privileged", "docker.sock", "--pid=host", "--net=host", "--network=host", "--ipc=host", "--cap-add", "--device")
REQUIRED_DOCKER_ARGS = ("--rm", "--read-only", "--cap-drop", "ALL", "no-new-privileges", "--pids-limit", "--memory", "--memory-swap", "--cpus", "--user")

Runner = Callable[[Sequence[str], float], subprocess.CompletedProcess]


def _default_runner(argv: Sequence[str], timeout: float) -> subprocess.CompletedProcess:
    return subprocess.run(list(argv), capture_output=True, timeout=timeout)


def docker_available(runner: Optional[Runner] = None) -> bool:
    runner = runner or _default_runner
    if shutil.which("docker") is None:
        return False
    try:
        return runner(["docker", "version", "--format", "{{.Server.Version}}"], 10).returncode == 0
    except Exception:  # noqa: BLE001
        return False


def build_docker_argv(
    command: str,
    workspace: Path,
    *,
    container: str,
    image: str = DEFAULT_IMAGE,
    network: bool = False,
    network_name: Optional[str] = None,
    env_file: Optional[str] = None,
    mounts: Optional[Sequence[tuple[str, str, str]]] = None,
    writable: bool = False,
    memory: str = "512m",
    cpus: str = "1",
    pids: int = 128,
) -> list[str]:
    argv = [
        "docker", "run", "--rm", "--name", container,
        "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--pids-limit", str(pids), "--memory", memory, "--memory-swap", memory, "--cpus", cpus,  # swap = memori: tanpa ini 512m + 512m swap lolos (B7)
        "--user", "1000:1000", "--tmpfs", "/tmp:rw,size=64m",
        "-v", f"{workspace}:/workspace:{'rw' if writable else 'ro'}", "-w", "/workspace",
    ]
    if network_name:
        argv += ["--network", network_name]  # jaringan internal milik proxy allowlist (Fase 9.6c); hanya nama berawalan ``works-tool-`` lolos hardening_problems
    elif not network:
        argv += ["--network", "none"]
    if env_file:
        argv += ["--env-file", env_file]  # nilai (bisa rahasia) lewat berkas sementara, bukan argv: argv terlihat proses lokal lain selama panggilan
    for host, container_path, mode in mounts or ():  # folder data tool (Fase 9.6e): hanya di bawah /mnt/, mode ro/rw
        argv += ["-v", f"{host}:{container_path}:{mode}"]
    return argv + [image, "sh", "-c", command]


def hardening_problems(argv: Sequence[str]) -> list[str]:
    """Daftar pelanggaran pengerasan pada argv ``docker run`` (kosong = aman)."""
    joined = " ".join(argv)
    problems = [f"argumen terlarang: {bad}" for bad in FORBIDDEN_DOCKER_ARGS if bad in joined]
    problems += [f"argumen wajib hilang: {need}" for need in REQUIRED_DOCKER_ARGS if need not in argv and need not in joined]
    for index, arg in enumerate(argv):
        if arg == "-v" and index + 1 < len(argv):
            target = argv[index + 1].rsplit(":", 2)[-2:-1]  # host:container:mode; host boleh memuat "C:" sehingga dipotong dari kanan
            if not target or not (target[0] == "/workspace" or target[0].startswith(EXTRA_MOUNT_ROOT)):
                problems.append("mount di luar /workspace dan /mnt/")
        if arg == "-e" and index + 1 < len(argv) and "=" in argv[index + 1]:
            problems.append("nilai environment lewat -e (gunakan --env-file)")
        if arg == "--network" and index + 1 < len(argv) and argv[index + 1] != "none" and not argv[index + 1].startswith(TOOL_NETWORK_PREFIX):
            problems.append("jaringan tidak dimatikan")
    return problems


_ENV_KEY = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def write_env_file(env: dict[str, str]) -> str:
    """Tulis ``KEY=VALUE`` ke berkas sementara milik pengguna saja (0600) dan kembalikan path-nya; pemanggil WAJIB menghapusnya.

    Format ``--env-file`` Docker satu baris per variabel, jadi nilai berbaris-baru atau NUL ditolak (bukan dipotong diam-diam).
    """
    lines = []
    for key, value in env.items():
        if not _ENV_KEY.match(key) or any(ch in str(value) for ch in (chr(10), chr(13), chr(0))):
            raise ExecutorError(f"The environment value for {key} is not valid.")
        lines.append(f"{key}={value}")
    handle, path = tempfile.mkstemp(prefix="works-env-", suffix=".env")
    try:
        os.chmod(path, 0o600)
        with os.fdopen(handle, "w", encoding="utf-8", newline=chr(10)) as out:
            out.write(chr(10).join(lines) + chr(10))
    except BaseException:
        os.unlink(path)
        raise
    return path


class DockerExecutor(Executor):
    name = "docker"

    def __init__(self, image: str = DEFAULT_IMAGE, network: bool = False, runner: Optional[Runner] = None, network_name: Optional[str] = None, env: Optional[dict[str, str]] = None, mounts: Optional[Sequence[tuple[str, str, str]]] = None) -> None:
        if image not in ALLOWED_IMAGES:
            raise ExecutorError(f"The container image is not on the allowed list: {image!r}.")
        self.image, self.network, self._injected_runner, self.network_name, self.env, self.mounts = image, network, runner, network_name, env, mounts

    @property
    def _runner(self) -> Runner:
        # Dicari saat dipanggil (bukan diikat saat definisi) supaya tes yang mengganti ``_default_runner`` benar-benar berlaku, dengan atau tanpa daemon.
        return self._injected_runner or _default_runner

    def run(self, command: str, cwd: Path, *, timeout: Optional[float] = None, max_output: int = MAX_OUTPUT_BYTES, writable: bool = True, env: Optional[dict[str, str]] = None) -> ExecResult:
        limit = clamp_timeout(timeout)
        container = f"works-{uuid.uuid4().hex[:12]}"
        merged = {**(self.env or {}), **(env or {})}
        env_file = write_env_file(merged) if merged else None
        try:
            argv = build_docker_argv(command, cwd, container=container, image=self.image, network=self.network, network_name=self.network_name, env_file=env_file, mounts=self.mounts, writable=writable)
            problems = hardening_problems(argv)
            if problems:  # tidak boleh terjadi; gagal tertutup bila konfigurasi dilonggarkan
                raise ExecutorError("; ".join(problems))
            try:
                completed = self._runner(argv, limit)
            except subprocess.TimeoutExpired:
                try:
                    self._runner(["docker", "kill", container], 15)
                except (subprocess.SubprocessError, OSError):  # kill yang gagal tidak boleh menutupi laporan timeout (21.6-9, H-05)
                    pass
                return ExecResult(exit_code=None, stdout="", stderr="Timed out.", timed_out=True, backend=self.name)
            except FileNotFoundError as exc:
                raise ExecutorError("Docker was not found.") from exc
        finally:
            if env_file:
                try:
                    os.unlink(env_file)
                except OSError:
                    pass
        stderr_text = (completed.stderr or b"").decode("utf-8", errors="replace")
        if completed.returncode == 125 or "Cannot connect to the Docker daemon" in stderr_text or "failed to connect to the docker API" in stderr_text:
            raise ExecutorError("Docker is not running.")
        stdout, cut_out = _cap(completed.stdout or b"", max_output)
        stderr, cut_err = _cap(completed.stderr or b"", max_output)
        return ExecResult(exit_code=completed.returncode, stdout=stdout, stderr=stderr, truncated=cut_out or cut_err, backend=self.name)


def get_executor(backend: Optional[str] = None) -> Executor:
    """``WORKS_EXEC_BACKEND`` = ``host`` (default) atau ``docker``."""
    choice = (backend or os.getenv("WORKS_EXEC_BACKEND") or "host").strip().lower()
    if choice == "docker":
        return DockerExecutor()
    return HostExecutor()
