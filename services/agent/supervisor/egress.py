"""Jaringan dan proxy keluar untuk kontainer penilai (Fase 9.1).

Dua jaringan Docker: ``works-judge-internal`` (``--internal``: tanpa rute keluar) dan ``works-judge-egress`` (bridge biasa). Proxy allowlist
(``supervisor/egress/egress_proxy.py``) tersambung ke keduanya; kontainer penilai hanya ke ``internal``. Jadi kontainer penilai tidak bisa
menjangkau apa pun selain lewat proxy, dan proxy hanya meneruskan ``api.anthropic.com:443`` (diukur di audit 9.0: IP langsung dan DNS gagal).
"""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Callable, Optional, Sequence

INTERNAL_NETWORK = "works-judge-internal"
EGRESS_NETWORK = "works-judge-egress"
PROXY_NAME = "works-judge-proxy"
PROXY_IMAGE = "python:3.12-slim"
PROXY_PORT = 3128
ALLOWED_HOSTS = "api.anthropic.com"
PROXY_DIR = Path(__file__).resolve().parent / "egress"

Runner = Callable[[Sequence[str], float], subprocess.CompletedProcess]


class EgressError(Exception):
    pass


def _default_runner(argv: Sequence[str], timeout: float) -> subprocess.CompletedProcess:
    return subprocess.run(list(argv), capture_output=True, timeout=timeout)


def _docker(runner: Runner, *args: str, timeout: float = 60, check: bool = True) -> str:
    try:
        completed = runner(["docker", *args], timeout)
    except FileNotFoundError as exc:
        raise EgressError("Docker was not found.") from exc
    except subprocess.TimeoutExpired as exc:
        raise EgressError("Docker did not answer in time.") from exc
    if check and completed.returncode != 0:
        raise EgressError("Perintah docker gagal: " + (completed.stderr or b"").decode("utf-8", errors="replace").strip()[:200])
    return (completed.stdout or b"").decode("utf-8", errors="replace").strip()


def _norm(path: object) -> str:
    return str(path).replace("\\", "/").rstrip("/").lower()


def proxy_run_argv(proxy_dir: Path = PROXY_DIR) -> list[str]:
    """Argumen ``docker run`` proxy: non-root, read-only, tanpa capability, kode dipasang ``:ro``."""
    return [
        "docker", "run", "-d", "--name", PROXY_NAME, "--restart", "unless-stopped", "--network", EGRESS_NETWORK,
        "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "128", "--memory", "128m", "--memory-swap", "128m",
        "--user", "1000:1000", "-e", f"ALLOW_HOSTS={ALLOWED_HOSTS}", "-e", f"PORT={PROXY_PORT}",
        "-v", f"{Path(proxy_dir).as_posix()}:/app:ro", PROXY_IMAGE, "python", "/app/egress_proxy.py",
    ]


def ensure_egress(runner: Optional[Runner] = None, proxy_dir: Path = PROXY_DIR) -> str:
    """Pastikan jaringan dan proxy hidup (idempoten). Mengembalikan alamat proxy di jaringan ``internal`` (``http://ip:3128``)."""
    run = runner or _default_runner
    existing = set(_docker(run, "network", "ls", "--format", "{{.Name}}").split())
    if INTERNAL_NETWORK not in existing:
        _docker(run, "network", "create", "--internal", INTERNAL_NETWORK)
    if EGRESS_NETWORK not in existing:
        _docker(run, "network", "create", EGRESS_NETWORK)
    state = _docker(run, "inspect", "-f", "{{.State.Running}}|{{.State.Restarting}}|{{range .Mounts}}{{.Source}}{{end}}", PROXY_NAME, check=False)
    running, _, rest = state.partition("|")
    restarting, _, source = rest.partition("|")
    # Wadah yang berputar-putar restart (kode proxy di jalur lama sudah terhapus) tampak "Running", jadi periksa juga sumber mount.
    if running != "true" or restarting != "false" or _norm(source) != _norm(proxy_dir):
        _docker(run, "rm", "-f", PROXY_NAME, check=False)
        argv = proxy_run_argv(proxy_dir)
        try:
            started = run(argv, 120)
        except FileNotFoundError as exc:
            raise EgressError("Docker was not found.") from exc
        except subprocess.TimeoutExpired as exc:  # pull image pertama bisa > 120 dtk: sementara, bukan kegagalan permanen (21.6-4, D1-07)
            raise EgressError("Docker did not start the proxy in time.") from exc
        if started.returncode != 0:
            raise EgressError("Proxy keluar gagal dijalankan: " + (started.stderr or b"").decode("utf-8", errors="replace").strip()[:200])
        _docker(run, "network", "connect", INTERNAL_NETWORK, PROXY_NAME)
    address = _docker(run, "inspect", "-f", "{{(index .NetworkSettings.Networks \"" + INTERNAL_NETWORK + "\").IPAddress}}", PROXY_NAME)
    if not address or not address.replace(".", "").isdigit():
        raise EgressError("Alamat proxy di jaringan internal tidak ditemukan.")
    return f"http://{address}:{PROXY_PORT}"

