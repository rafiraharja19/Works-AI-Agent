"""Jaringan keluar per panggilan untuk tool aktif (Fase 9.6c): satu jaringan internal + satu proxy allowlist yang HANYA hidup selama panggilan.

Tool yang manifest-nya meminta domain berjalan di jaringan ``works-tool-<id>`` (``--internal``: tanpa rute keluar, tanpa DNS keluar). Satu-satunya jalan
keluar adalah proxy CONNECT (kode yang sama dengan penilai, ``supervisor/egress/egress_proxy.py``, dimuat sebagai berkas ``:ro`` tanpa mengimpor
``supervisor``) yang hanya meneruskan ``host:443`` untuk domain di manifest. Jaringan dan proxy dibuang di ``finally``; domain tool A tidak pernah
terbuka bagi tool B. Klien HTTPS pustaka standar (``urllib``) memakai ``HTTPS_PROXY``.
"""

from __future__ import annotations

import re
import subprocess
import time
import uuid
from pathlib import Path
from typing import Callable, Optional, Sequence

PROXY_DIR = Path(__file__).resolve().parent / "supervisor" / "egress"
PROXY_IMAGE = "python:3.12-slim"
PROXY_PORT = 3128
EGRESS_NETWORK = "works-tool-egress"
NETWORK_PREFIX = "works-tool-"
HOST_RE = re.compile(r"^(?=.{1,253}\Z)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}\Z")
READY_SECONDS = 10.0

Runner = Callable[[Sequence[str], float], subprocess.CompletedProcess]


class ToolNetError(Exception):
    pass


def _default_runner(argv: Sequence[str], timeout: float) -> subprocess.CompletedProcess:
    return subprocess.run(list(argv), capture_output=True, timeout=timeout)


def valid_hosts(hosts: object) -> list[str]:
    """Domain bersih (huruf kecil, bukan IP/internal) atau ``ToolNetError``. Pemeriksaan kedua setelah gerbang manifest."""
    if not isinstance(hosts, list) or not hosts or len(hosts) > 10:
        raise ToolNetError("the domain list is not valid")
    cleaned = []
    for host in hosts:
        if not isinstance(host, str) or not HOST_RE.match(host.lower()) or host.lower().endswith((".local", ".internal", ".localhost")):
            raise ToolNetError(f"the domain is not valid: {host!r}")
        cleaned.append(host.lower())
    return sorted(set(cleaned))


class ToolNetwork:
    """Konteks: ``with ToolNetwork(hosts) as net:`` lalu ``net.name`` dan ``net.env`` dipakai ``DockerExecutor``."""

    def __init__(self, hosts: object, runner: Optional[Runner] = None, proxy_dir: Path = PROXY_DIR) -> None:
        self.hosts = valid_hosts(hosts)
        self._run, self._proxy_dir = runner or _default_runner, proxy_dir
        token = uuid.uuid4().hex[:10]
        self.name, self._proxy = f"{NETWORK_PREFIX}{token}", f"works-tool-proxy-{token}"
        self.env: dict[str, str] = {}
        self._made_network = self._made_proxy = False

    def _docker(self, *args: str, timeout: float = 60, check: bool = True) -> str:
        try:
            done = self._run(["docker", *args], timeout)
        except FileNotFoundError as exc:
            raise ToolNetError("Docker was not found.") from exc
        except subprocess.TimeoutExpired as exc:
            raise ToolNetError("Docker did not answer in time.") from exc
        if check and done.returncode != 0:
            raise ToolNetError("A docker command failed: " + (done.stderr or b"").decode("utf-8", errors="replace").strip()[:200])
        return (done.stdout or b"").decode("utf-8", errors="replace").strip()

    def __enter__(self) -> "ToolNetwork":
        try:
            if EGRESS_NETWORK not in self._docker("network", "ls", "--format", "{{.Name}}").split():
                self._docker("network", "create", EGRESS_NETWORK)
            self._docker("network", "create", "--internal", self.name)
            self._made_network = True
            self._docker(
                "run", "-d", "--rm", "--name", self._proxy, "--network", EGRESS_NETWORK,
                "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64", "--memory", "96m", "--memory-swap", "96m",
                "--user", "1000:1000", "-e", "ALLOW_HOSTS=" + ",".join(self.hosts), "-e", f"PORT={PROXY_PORT}",
                "-v", f"{Path(self._proxy_dir).as_posix()}:/app:ro", PROXY_IMAGE, "python", "/app/egress_proxy.py",
            )
            self._made_proxy = True
            self._docker("network", "connect", self.name, self._proxy)
            self._wait_ready()
            address = self._docker("inspect", "-f", "{{(index .NetworkSettings.Networks \"" + self.name + "\").IPAddress}}", self._proxy)
            if not address or not address.replace(".", "").isdigit():
                raise ToolNetError("The proxy address was not found.")
            url = f"http://{address}:{PROXY_PORT}"
            self.env = {"HTTPS_PROXY": url, "https_proxy": url}
            return self
        except BaseException:
            self.close()
            raise

    def _wait_ready(self) -> None:
        deadline = time.monotonic() + READY_SECONDS
        while time.monotonic() < deadline:
            logs = self._docker("logs", self._proxy, check=False, timeout=15)
            if "proxy listening" in logs:
                return
            time.sleep(0.2)
        raise ToolNetError("The outbound proxy is not ready.")

    def close(self) -> None:
        if self._made_proxy:
            self._docker("rm", "-f", self._proxy, check=False, timeout=30)
        if self._made_network:
            self._docker("network", "rm", self.name, check=False, timeout=30)
        self._made_proxy = self._made_network = False

    def __exit__(self, *exc_info: object) -> None:
        self.close()
