"""Nyalakan server lokal sekali klik (25.2, KL-1): hanya Ollama dan LM Studio, hanya dari lokasi pasang resmi yang dipin di sini.

Keamanan: perintah dan argumen tetap (tabel ``RUNTIMES``), tanpa shell, tanpa masukan dari permintaan, pengguna, atau model.
Berkas program hanya ditemukan dari: lokasi pasang bawaan, dan (khusus Ollama) ``InstallLocation`` pada kunci Uninstall resmi
ber-AppId tetap. ``PATH`` tidak pernah dibaca. Proses dijalankan lewat peluncur perantara (``local_runtime_launch.py``) yang langsung keluar,
jadi server tidak mati saat Works Quit (``taskkill /T`` backend), dan tanpa rahasia Works di lingkungannya.
"""

from __future__ import annotations

import http.client
import os
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path, PureWindowsPath
from typing import Any, Callable, Optional

START_TIMEOUT_SECONDS = 20.0
STARTING_GRACE_SECONDS = 30.0  # sesudah menjalankan, klik berikutnya hanya menunggu port selama ini (peluncur sudah keluar: tidak ada handle proses)
LAUNCH_TIMEOUT_SECONDS = 10.0
LAUNCHER = Path(__file__).with_name("local_runtime_launch.py")
POLL_SECONDS = 0.25
HOST = "127.0.0.1"
# AppId tetap dari ollama/ollama `app/ollama.iss`; Inno Setup menaruh kuncinya di bawah "<AppId>_is1".
OLLAMA_UNINSTALL_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{44E83376-CE68-45EB-8FC1-393500EB558C}_is1"


@dataclass(frozen=True)
class Runtime:
    preset_id: str
    name: str
    port: int  # sama dengan port di catalog/provider_presets.json (dijaga test)
    exe_name: str
    args: tuple[str, ...]


RUNTIMES: dict[str, Runtime] = {
    "ollama": Runtime("ollama", "Ollama", 11434, "ollama.exe", ("serve",)),
    "lmstudio": Runtime("lmstudio", "LM Studio", 1234, "lms.exe", ("server", "start")),
}

_locks = {preset_id: threading.Lock() for preset_id in RUNTIMES}  # satu kunci per program: menyalakan LM Studio tidak menahan Ollama
_started_at: dict[str, float] = {}  # waktu menjalankan terakhir per program (keadaan "starting"): klik berikutnya dalam STARTING_GRACE_SECONDS tidak menjalankan salinan kedua


class UnknownRuntime(Exception):
    pass


def _clean_dir(value: Any) -> Optional[PureWindowsPath]:
    """Folder lokal absolut: bukan UNC/`\\\\?\\`, bukan relatif, tanpa `..`, tanpa karakter kontrol atau tanda kutip."""
    if not isinstance(value, str) or not value.strip() or any(ord(ch) < 32 or ch in '"<>|*?' for ch in value) or ":" in value.strip()[2:]:
        return None
    path = PureWindowsPath(value.strip())
    if len(path.drive) != 2 or path.drive[1] != ":" or not path.root or ".." in path.parts:
        return None
    return path


def _exe_in(folder: Any, exe_name: str) -> Optional[str]:
    path = _clean_dir(folder)
    if path is None:
        return None
    candidate = str(path / exe_name)
    return candidate if os.path.isfile(candidate) else None


def read_install_location() -> list[str]:
    """`InstallLocation` kunci Uninstall resmi Ollama: HKCU lalu HKLM. Kosong di luar Windows atau bila kunci tidak ada."""
    if sys.platform != "win32":
        return []
    import winreg

    found: list[str] = []
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        try:
            with winreg.OpenKey(hive, OLLAMA_UNINSTALL_KEY) as key:
                value, kind = winreg.QueryValueEx(key, "InstallLocation")
        except OSError:
            continue
        if kind == winreg.REG_SZ and isinstance(value, str):
            found.append(value)
    return found


def locate(preset_id: str, *, env: Optional[dict[str, str]] = None, registry: Callable[[], list[str]] = read_install_location) -> Optional[str]:
    """Path berkas program yang terpasang, atau None. Hanya lokasi yang dipin; tidak membaca PATH."""
    runtime = _runtime(preset_id)
    env = os.environ if env is None else env
    if preset_id == "lmstudio":
        home = env.get("USERPROFILE")
        return _exe_in(str(PureWindowsPath(home) / ".lmstudio" / "bin") if home else None, runtime.exe_name)
    local = env.get("LOCALAPPDATA")
    found = _exe_in(str(PureWindowsPath(local) / "Programs" / "Ollama") if local else None, runtime.exe_name)
    if found:
        return found
    for location in registry():
        found = _exe_in(location, runtime.exe_name)
        if found:
            return found
    return None


def _runtime(preset_id: str) -> Runtime:
    runtime = RUNTIMES.get(preset_id) if isinstance(preset_id, str) else None
    if runtime is None:
        raise UnknownRuntime(preset_id)
    return runtime


def port_alive(port: int, timeout: float = 2.0) -> bool:
    """Server menjawab HTTP di 127.0.0.1:port (status apa pun). Port terbuka saja belum cukup: Ollama membuka port sebelum siap menjawab."""
    try:
        connection = http.client.HTTPConnection(HOST, port, timeout=timeout)
        try:
            connection.request("GET", "/")
            connection.getresponse().read(1)
            return True
        finally:
            connection.close()
    except (OSError, http.client.HTTPException):
        return False


def child_env() -> dict[str, str]:
    """Env backend tanpa nama rahasia Works (token API, kunci provider, ``WORKS_*``). Bukan ``minimal_env``: Ollama butuh ``OLLAMA_*``, ``PATH``, ``CUDA_*``."""
    import secret_patterns

    secret = secret_patterns.works_secret_names() | secret_patterns.EXTRA_DENIED_ENV
    return {name: value for name, value in os.environ.items() if name.upper() not in secret and not name.upper().startswith(secret_patterns.WORKS_ENV_PREFIXES)}


def spawn_detached(argv: list[str]) -> None:
    """Jalankan `argv` terlepas lewat peluncur perantara: interpreter yang sama, tanpa shell, tanpa jendela, env tersaring. Melempar OSError bila ditolak."""
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    done = subprocess.run(  # noqa: S603  # interpreter + berkas peluncur tetap + argv dari tabel RUNTIMES dan path terverifikasi, tanpa shell
        [sys.executable, "-I", str(LAUNCHER), *argv],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
        shell=False,
        creationflags=flags,
        env=child_env(),
        timeout=LAUNCH_TIMEOUT_SECONDS,
        check=False,
    )
    if done.returncode != 0:
        raise OSError(f"peluncur menolak atau gagal (kode {done.returncode})")


def status(*, locator: Optional[Callable[[str], Optional[str]]] = None, alive: Optional[Callable[[int], bool]] = None) -> list[dict[str, Any]]:
    """Per runtime: terpasang (lokasi resmi) dan port menjawab. Tidak mengembalikan path."""
    locator, alive = locator or locate, alive or port_alive  # dicari saat dipanggil, agar test bisa mengganti fungsi modul
    return [{"preset_id": r.preset_id, "name": r.name, "installed": locator(r.preset_id) is not None, "running": alive(r.port)} for r in RUNTIMES.values()]


def start(
    preset_id: str,
    *,
    locator: Optional[Callable[[str], Optional[str]]] = None,
    alive: Optional[Callable[[int], bool]] = None,
    spawn: Optional[Callable[[list[str]], Any]] = None,
    sleep: Optional[Callable[[float], None]] = None,
    now: Optional[Callable[[], float]] = None,
    timeout: float = START_TIMEOUT_SECONDS,
    on_spawn: Optional[Callable[[bool], None]] = None,
) -> dict[str, Any]:
    """Hasil `{status, preset_id, name, spawned}`; status: `already_running`, `not_installed`, `started`, `timeout`, `failed`. `spawned` = proses dijalankan.

    `on_spawn(ok)` dipanggil tepat setelah percobaan menjalankan (juga yang gagal), sebelum menunggu port: dipakai rute untuk mencatat audit."""
    custom_alive = alive is not None
    locator, alive, spawn, sleep, now = locator or locate, alive or port_alive, spawn or spawn_detached, sleep or time.sleep, now or time.monotonic
    runtime = _runtime(preset_id)
    result = {"preset_id": runtime.preset_id, "name": runtime.name, "spawned": False}
    with _locks[runtime.preset_id]:  # panggilan kedua menunggu yang pertama lalu melihat port hidup: tidak pernah menjalankan dua proses
        if alive(runtime.port):
            return {**result, "status": "already_running"}
        exe = locator(runtime.preset_id)
        if exe is None:
            return {**result, "status": "not_installed"}
        started = _started_at.get(runtime.preset_id)
        if started is not None and now() - started < STARTING_GRACE_SECONDS:
            pass  # baru dijalankan klik sebelumnya (mis. start lambat): hanya tunggu portnya, jangan jalankan salinan kedua
        else:
            try:
                spawn([exe, *runtime.args])
            except (OSError, subprocess.SubprocessError):
                if on_spawn:
                    on_spawn(False)
                return {**result, "status": "failed"}
            _started_at[runtime.preset_id] = now()
            result["spawned"] = True
            if on_spawn:
                on_spawn(True)
        deadline = now() + timeout
        probe = alive if custom_alive else (lambda port: port_alive(port, timeout=max(0.2, min(2.0, deadline - now()))))  # L-25-1: probe tak melewati sisa deadline
        while True:
            if probe(runtime.port):
                return {**result, "status": "started"}
            if now() >= deadline:
                return {**result, "status": "timeout"}
            sleep(POLL_SECONDS)
