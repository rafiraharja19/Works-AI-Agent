"""Dependensi pihak ketiga untuk tool (Fase 9.6f): supervisor yang membangun kunci dan salinan paket, bukan klaim kandidat.

Kandidat hanya menulis ``requirements.txt`` (``paket==versi``, maks 5). Supervisor:

1. ``pip download --only-binary=:all:`` di kontainer yang hanya bisa menjangkau ``pypi.org`` dan ``files.pythonhosted.org`` (proxy allowlist per panggilan,
   ``tool_net``). Hanya wheel: tidak ada ``setup.py`` yang dijalankan saat pemasangan;
2. membaca metadata tiap wheel di sisi host (zip dibaca sebagai data): nama, versi, lisensi, dan SHA-256. Lisensi di luar daftar yang diizinkan atau paket
   di daftar tolak = ditolak. Hasilnya ``deps.lock`` (``paket==versi --hash=sha256:...``);
3. memasang OFFLINE (``--no-index --require-hashes --no-deps``) ke ``site/`` di kontainer tanpa jaringan;
4. mencatat hash pohon ``site/``. Hash itu dicatat di registry (detail tahap ``dependensi``) dan dicek tiap kali tool dijalankan.

Modul ini tidak menjalankan kode paket di proses backend.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import tempfile
import zipfile
from dataclasses import dataclass, field
from email.parser import Parser
from pathlib import Path
from typing import Any, Optional

import executor as host_executor
import skill_format
import tool_net
from supervisor.gates import ALLOWED_LICENSES

STAGE = "dependensi"
PYPI_HOSTS = ["pypi.org", "files.pythonhosted.org"]
MAX_PACKAGES = 5
MAX_WHEELS = 30
MAX_TOTAL_BYTES = 80 * 1024 * 1024
REQ_LINE = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)==([A-Za-z0-9._+!]+)$")
DENIED_PACKAGES = frozenset({"docker", "paramiko", "fabric", "pexpect", "pywin32", "psutil", "ptyprocess", "invoke", "plumbum", "sh", "pyautogui", "keyring"})
DOWNLOAD_COMMAND = "python -m pip download --no-cache-dir --disable-pip-version-check --only-binary=:all: -r /workspace/requirements.txt -d /mnt/out/wheels"
INSTALL_COMMAND = (
    "python -m pip install --no-cache-dir --disable-pip-version-check --no-index --find-links /mnt/out/wheels --require-hashes --no-deps --no-compile "
    "-r /mnt/out/deps.lock --target /mnt/out/site"
)
TIMEOUT_SECONDS = 240
CLASSIFIER_LICENSES = {
    "MIT License": "MIT", "BSD License": "BSD-3-Clause", "Apache Software License": "Apache-2.0", "ISC License (ISCL)": "ISC",
    "Python Software Foundation License": "PSF-2.0", "Mozilla Public License 2.0 (MPL 2.0)": "MPL-2.0", "The Unlicense (Unlicense)": "Unlicense",
}
FREE_TEXT_LICENSES = {"mit": "MIT", "mit license": "MIT", "bsd": "BSD-3-Clause", "bsd license": "BSD-3-Clause", "bsd-3-clause": "BSD-3-Clause", "bsd-2-clause": "BSD-2-Clause",
                      "apache 2.0": "Apache-2.0", "apache-2.0": "Apache-2.0", "apache software license": "Apache-2.0", "apache license 2.0": "Apache-2.0", "isc": "ISC", "psf": "PSF-2.0"}


@dataclass
class DepsResult:
    passed: bool
    findings: list[str] = field(default_factory=list)
    retryable: bool = False
    has_deps: bool = False
    lock: list[dict[str, str]] = field(default_factory=list)
    hash: str = ""
    out_dir: Optional[Path] = None

    @property
    def detail(self) -> str:
        if not self.has_deps:
            return "tanpa dependensi"
        return "hash=" + self.hash + "; " + ", ".join(f"{p['name']}=={p['version']} ({p['license']})" for p in self.lock)


def parse_requirements(path: Path) -> tuple[list[tuple[str, str]], list[str]]:
    problems: list[str] = []
    items: list[tuple[str, str]] = []
    for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        match = REQ_LINE.match(line)
        if not match:
            problems.append(f"requirements.txt baris {number}: hanya 'paket==versi' (tanpa opsi, URL, atau rentang)")
            continue
        name = match.group(1).lower().replace("_", "-")
        if name in DENIED_PACKAGES:
            problems.append(f"paket tidak diizinkan: {name}")
        items.append((name, match.group(2)))
    if len(items) > MAX_PACKAGES:
        problems.append(f"maksimal {MAX_PACKAGES} paket di requirements.txt")
    if len({n for n, _ in items}) != len(items):
        problems.append("paket ganda di requirements.txt")
    return items, problems


def normalize_license(metadata: Any) -> str:
    """SPDX dari metadata wheel: ``License-Expression``, lalu classifier, lalu teks bebas yang dikenal; selain itu kosong."""
    expression = (metadata.get("License-Expression") or "").strip()
    if expression:
        return expression
    for classifier in metadata.get_all("Classifier") or []:
        if classifier.startswith("License :: OSI Approved :: "):
            mapped = CLASSIFIER_LICENSES.get(classifier.split(" :: ")[-1].strip())
            if mapped:
                return mapped
    return FREE_TEXT_LICENSES.get((metadata.get("License") or "").strip().lower(), "")


def read_wheel(path: Path) -> dict[str, str]:
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    with zipfile.ZipFile(path) as archive:
        names = [n for n in archive.namelist() if n.endswith(".dist-info/METADATA")]
        if len(names) != 1:
            raise ValueError("METADATA wheel tidak ditemukan")
        metadata = Parser().parsestr(archive.read(names[0]).decode("utf-8", errors="replace"))
    return {"name": (metadata.get("Name") or "").lower().replace("_", "-"), "version": metadata.get("Version") or "", "license": normalize_license(metadata), "sha256": digest}


def write_lock(items: list[dict[str, str]]) -> str:
    return "".join(f"{i['name']}=={i['version']} --hash=sha256:{i['sha256']}  # license: {i['license']}\n" for i in sorted(items, key=lambda i: i["name"]))


_TRANSIENT_PIP = re.compile(
    r"(retrying|connection (broken|reset|aborted|refused|error)|newconnectionerror|max retries|timed? ?out|timeout|temporary failure|name or service|network is unreachable|could not fetch url|ssl(error)?:|proxy error|remote end closed|read error)",
    re.IGNORECASE,
)  # galat jaringan sementara pada pip (21.6-4, D1-08); "no matching distribution" dll tetap penolakan sungguhan


def build(candidate_dir: Path, out_dir: Path, *, download_executor: Any = None, install_executor: Any = None, network_factory: Any = None) -> DepsResult:
    """Bangun ``out_dir/site`` dan ``out_dir/deps.lock`` untuk ``candidate_dir/requirements.txt``. Tanpa berkas itu = lulus tanpa dependensi."""
    requirements = Path(candidate_dir) / "requirements.txt"
    if not requirements.is_file():
        return DepsResult(True)
    wanted, problems = parse_requirements(requirements)
    if problems or not wanted:
        return DepsResult(False, problems or ["requirements.txt kosong"], has_deps=True)
    out_dir = Path(out_dir)
    if out_dir.exists():
        shutil.rmtree(out_dir)
    (out_dir / "wheels").mkdir(parents=True)
    (out_dir / "site").mkdir()
    with tempfile.TemporaryDirectory(prefix="works-deps-") as scratch:
        work = Path(scratch) / "w"
        work.mkdir()
        shutil.copy(requirements, work / "requirements.txt")
        mounts = [(out_dir.resolve().as_posix(), "/mnt/out", "rw")]
        try:
            with (network_factory or tool_net.ToolNetwork)(PYPI_HOSTS) as net:
                runner = download_executor or host_executor.DockerExecutor(network=False, network_name=net.name, env=net.env, mounts=mounts)
                downloaded = runner.run(DOWNLOAD_COMMAND, work, timeout=TIMEOUT_SECONDS, writable=False)
        except (host_executor.ExecutorError, tool_net.ToolNetError) as exc:
            return DepsResult(False, [f"unavailable: {exc}"], retryable=True, has_deps=True)
        if downloaded.timed_out or (downloaded.exit_code != 0 and _TRANSIENT_PIP.search((downloaded.stderr or "") + (downloaded.stdout or ""))):
            return DepsResult(False, [f"unavailable: PyPI tidak dapat dijangkau ({' '.join(((downloaded.stderr or downloaded.stdout or 'batas waktu')).split())[-160:]})"], retryable=True, has_deps=True)  # D1-08: jaringan sementara bukan penolakan
        if downloaded.exit_code != 0:
            return DepsResult(False, ["pip download gagal: " + " ".join((downloaded.stderr or downloaded.stdout or "gagal").split())[-300:]], has_deps=True)
        wheels = sorted((out_dir / "wheels").glob("*.whl"))
        if not wheels or len(wheels) > MAX_WHEELS or sum(w.stat().st_size for w in wheels) > MAX_TOTAL_BYTES:
            return DepsResult(False, [f"jumlah/ukuran wheel di luar batas ({len(wheels)} berkas)"], has_deps=True)
        lock_items, findings = [], []
        for wheel in wheels:
            try:
                info = read_wheel(wheel)
            except (ValueError, zipfile.BadZipFile) as exc:
                findings.append(f"{wheel.name}: {exc}")
                continue
            if info["name"] in DENIED_PACKAGES:
                findings.append(f"paket tidak diizinkan (transitif): {info['name']}")
            if info["license"] not in ALLOWED_LICENSES:
                findings.append(f"{info['name']}: lisensi {info['license'] or '(tidak terbaca dari metadata)'} tidak ada di daftar yang diizinkan")
            lock_items.append(info)
        pinned = {i["name"]: i["version"] for i in lock_items}
        for name, version in wanted:
            if pinned.get(name) != version:
                findings.append(f"{name}=={version} tidak terunduh sebagai versi itu")
        if findings:
            return DepsResult(False, findings, has_deps=True)
        (out_dir / "deps.lock").write_text(write_lock(lock_items), encoding="utf-8")
        try:
            installed = (install_executor or host_executor.DockerExecutor(network=False, mounts=mounts)).run(INSTALL_COMMAND, work, timeout=TIMEOUT_SECONDS, writable=False)
        except host_executor.ExecutorError as exc:
            return DepsResult(False, [f"unavailable: {exc}"], retryable=True, has_deps=True)
        if installed.timed_out or installed.exit_code != 0:
            return DepsResult(False, ["pemasangan offline gagal: " + " ".join((installed.stderr or installed.stdout or "gagal").split())[-300:]], has_deps=True)
    shutil.rmtree(out_dir / "wheels", ignore_errors=True)
    site = out_dir / "site"
    digest = skill_format.tree_hash(site)
    (out_dir / "deps.json").write_text(json.dumps({"hash": digest, "lock": lock_items}, indent=2), encoding="utf-8")
    return DepsResult(True, [], has_deps=True, lock=lock_items, hash=digest, out_dir=out_dir)
