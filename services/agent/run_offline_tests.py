"""Jalankan seluruh unit test offline dalam satu proses tanpa layanan nyata."""

from __future__ import annotations

import os
import shutil
import sys
import tempfile
import threading

# Timpa lingkungan pemanggil sebelum mengimpor modul aplikasi atau test.
# Data lokal (DB, files/) tidak boleh menyentuh %APPDATA%\Works milik pengguna selama test.
_CALLER_ENV: dict[str, str] = dict(os.environ)  # untuk `gh`: proksi mati di bawah akan memutusnya
_OFFLINE_DATA_DIR = tempfile.mkdtemp(prefix="works-offline-tests-")

os.environ.update(
    {
        "WORKS_DATA_DIR": _OFFLINE_DATA_DIR,
        "WORKS_CATALOG_FEED_DIR": os.path.join(_OFFLINE_DATA_DIR, "catalog-feed"),  # tes tidak boleh membaca folder manifes nyata pemilik
        "GEMINI_API_KEY": "offline-dummy-key",
        "TAVILY_API_KEY": "",
        "WORKS_DB_PATH": ":memory:",
        "WORKS_DISABLE_LOCAL_ACCESS": "1",
        "AI_CANARY_MODE": "off",  # bawaan produksi = all (Fase 12); test lama menguji perilaku legacy, test lain menyalakannya sendiri
        "AI_CONVERSATION_TREE": "off",  # bawaan produksi = on (Fase 12); test lama menguji jalur linear, test pohon menyalakannya sendiri
        "RETENTION_SWEEP_ENABLED": "false",
        "HTTP_PROXY": "http://127.0.0.1:9",
        "HTTPS_PROXY": "http://127.0.0.1:9",
        "NO_PROXY": "",
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHON_DOTENV_DISABLED": "1",
    }
)
sys.dont_write_bytecode = True
# Konsol/berkas Windows (cp1252) tidak dapat menulis emoji di log aplikasi; paksa UTF-8 agar hasil tidak bergantung terminal.
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="backslashreplace")

import argparse
import importlib
import inspect
import io
import ipaddress
import json
import socket
import re
import statistics
import subprocess
import time
import traceback
import unittest
from collections import Counter
from datetime import date
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from types import ModuleType
from typing import Any
from unittest.mock import patch


_APP_DIR: Path = Path(__file__).resolve().parent
# Proksi mati (HTTP_PROXY/HTTPS_PROXY di atas): koneksi ke sini = kode mencoba keluar jaringan, gagal karena proksi tak terjangkau.
_PROXY_SINK: tuple[str, int] = ("127.0.0.1", 9)


_CURRENT_TEST: str = ""


def _caller_label() -> str:
    """Bingkai terdalam milik aplikasi/test (bukan pustaka, bukan runner ini) yang memicu koneksi."""
    stack = [f for f in traceback.extract_stack() if _APP_DIR in Path(f.filename).parents and Path(f.filename) != Path(__file__).resolve() and ".venv" not in Path(f.filename).parts]
    suffix = f" <- {_CURRENT_TEST}" if _CURRENT_TEST else ""  # id tes aktif: thread latar tidak punya bingkai test_*
    if not stack:
        return "(pemanggil tidak dikenali)"
    return f"{Path(stack[-1].filename).name}:{stack[-1].lineno} {stack[-1].name}{suffix}"


class NetworkGuard:
    """Blokir koneksi non-loopback dan catat pemanggil upaya keluar (termasuk lewat proksi mati)."""

    def __init__(self) -> None:
        self.blocked_connections: int = 0
        self.attempts: Counter[str] = Counter()

    def check_address(self, address: object) -> None:
        host: object = address[0] if isinstance(address, tuple) and address else None
        if isinstance(host, bytes):
            host = host.decode("ascii", errors="replace")
        if isinstance(host, str):
            if isinstance(address, tuple) and tuple(address[:2]) == _PROXY_SINK:
                self.attempts[f"{_caller_label()} (via proksi mati)"] += 1
                return
            if host.lower() == "localhost":
                return
            try:
                if ipaddress.ip_address(host).is_loopback:
                    return
            except ValueError:
                pass
        self.blocked_connections += 1
        caller: str = _caller_label()
        self.attempts[f"{caller} -> {host}"] += 1
        raise OSError(f"jaringan diblokir oleh run_offline_tests (pemanggil: {caller}, host: {host})")

    @contextmanager
    def active(self) -> Iterator[None]:
        original_connect = socket.socket.connect
        original_connect_ex = socket.socket.connect_ex
        original_create_connection = socket.create_connection

        def connect(sock: socket.socket, address: Any) -> None:
            self.check_address(address)
            return original_connect(sock, address)

        def connect_ex(sock: socket.socket, address: Any) -> int:
            self.check_address(address)
            return original_connect_ex(sock, address)

        def create_connection(address: Any, *args: Any, **kwargs: Any) -> socket.socket:
            self.check_address(address)
            return original_create_connection(address, *args, **kwargs)

        with (
            patch.object(socket.socket, "connect", connect),
            patch.object(socket.socket, "connect_ex", connect_ex),
            patch.object(socket, "create_connection", create_connection),
        ):
            yield


def _version_key(version: str) -> tuple[int, ...]:
    """Bagian numerik di awal versi ("3.10.3rc1" -> (3, 10, 3)); tanpa paket `packaging` (tidak ada di venv CI)."""
    match = re.match(r"\d+(?:\.\d+)*", version)
    parts: tuple[int, ...] = tuple(int(part) for part in match.group().split(".")) if match else (0,)
    return parts + (0,) * (6 - len(parts))


_SPECIFIER = re.compile(r"(==|>=|<=|!=|~=|>|<)\s*([0-9][^\s,;]*)")
_COMPARATORS: dict[str, Callable[[tuple[int, ...], tuple[int, ...]], bool]] = {
    "==": lambda have, want: have == want,
    "!=": lambda have, want: have != want,
    ">=": lambda have, want: have >= want,
    "<=": lambda have, want: have <= want,
    ">": lambda have, want: have > want,
    "<": lambda have, want: have < want,
    "~=": lambda have, want: have >= want and have[:2] == want[:2],  # shortcut: ~=X.Y dianggap X.Y.*, cukup untuk requirements ini
}


def check_requirements(lines: list[str], installed: Callable[[str], str | None]) -> list[str]:
    """Bandingkan spesifier requirements dengan versi terpasang; kembalikan pesan untuk tiap paket yang tidak memenuhi."""
    problems: list[str] = []
    for raw in lines:
        line: str = raw.split("#", 1)[0].strip()
        if not line or line.startswith("-"):
            continue
        name_match = re.match(r"[A-Za-z0-9][A-Za-z0-9._-]*", line)
        if name_match is None:
            continue
        name: str = name_match.group()
        specifiers: list[tuple[str, str]] = _SPECIFIER.findall(line[name_match.end() :])
        need: str = ",".join(op + ver for op, ver in specifiers) or "apa saja"
        version: str | None = installed(name)
        if version is None:
            problems.append(f"paket {name} tidak terpasang, butuh {need}")
        elif not all(_COMPARATORS[op](_version_key(version), _version_key(ver)) for op, ver in specifiers):
            problems.append(f"paket {name} terpasang {version}, butuh {need}")
    return problems


def _installed_version(name: str) -> str | None:
    from importlib import metadata

    try:
        return metadata.version(name)
    except metadata.PackageNotFoundError:
        return None


def stale_venv_problems() -> list[str]:
    problems: list[str] = []
    for path in sorted(_APP_DIR.glob("requirements*.txt")):
        problems += check_requirements(path.read_text(encoding="utf-8").splitlines(), _installed_version)
    return problems


def module_suite(module: ModuleType, loader: unittest.TestLoader) -> unittest.TestSuite:
    """Gabungkan TestCase standar dan fungsi test tanpa parameter wajib."""
    suite: unittest.TestSuite = loader.loadTestsFromModule(module)
    for name, function in inspect.getmembers(module, inspect.isfunction):
        if not name.startswith("test_") or function.__module__ != module.__name__:
            continue
        required: bool = any(
            parameter.default is inspect.Parameter.empty
            and parameter.kind
            in (
                inspect.Parameter.POSITIONAL_ONLY,
                inspect.Parameter.POSITIONAL_OR_KEYWORD,
                inspect.Parameter.KEYWORD_ONLY,
            )
            for parameter in inspect.signature(function).parameters.values()
        )
        if not required:
            suite.addTest(unittest.FunctionTestCase(function))
    return suite


def import_error_test(module_name: str, error: Exception) -> unittest.FunctionTestCase:
    """Catat kegagalan import sebagai error test, tanpa melewatkan modulnya."""
    def failed_import() -> None:
        raise error

    failed_import.__name__ = f"import_{module_name}"
    return unittest.FunctionTestCase(failed_import)


PER_TEST_LIMIT_SECONDS: float = 300.0


def _abort_hung_test(test_id: str) -> None:
    import faulthandler

    sys.stderr.write(f"\nTes macet lebih dari {PER_TEST_LIMIT_SECONDS:.0f} detik: {test_id}\n")
    faulthandler.dump_traceback(file=sys.stderr, all_threads=True)
    sys.stderr.flush()
    os._exit(1)


class NamedResult(unittest.TextTestResult):
    """Catat id tes aktif untuk laporan jaringan."""

    def startTest(self, test: unittest.TestCase) -> None:
        global _CURRENT_TEST
        _CURRENT_TEST = test.id()
        super().startTest(test)


class GuardedResult(NamedResult):
    """Hasil test yang memasang penjaga waktu per tes (dipakai di CI)."""

    _watchdog: threading.Timer | None = None

    def startTest(self, test: unittest.TestCase) -> None:
        super().startTest(test)
        self._watchdog = threading.Timer(PER_TEST_LIMIT_SECONDS, _abort_hung_test, args=(test.id(),))
        self._watchdog.daemon = True
        self._watchdog.start()

    def stopTest(self, test: unittest.TestCase) -> None:
        if self._watchdog is not None:
            self._watchdog.cancel()
        super().stopTest(test)


def parse_shard(value: str) -> tuple[int, int]:
    """Baca `I/N` (I berbasis 1, 1 <= I <= N) menjadi (I, N)."""
    try:
        index_text, count_text = value.split("/")
        index, count = int(index_text), int(count_text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"format shard harus I/N (mis. 1/2), bukan {value!r}") from None
    if not 1 <= index <= count:
        raise argparse.ArgumentTypeError(f"shard {value!r} tidak valid: syarat 1 <= I <= N")
    return index, count


DURATIONS_FILE: Path = _APP_DIR / "test_durations.json"


def load_durations(path: Path = DURATIONS_FILE) -> dict[str, float]:
    """Durasi per modul (detik) dari `durasi_detik` di JSON; berkas tidak ada = kosong."""
    if not path.exists():
        return {}
    return {name: float(seconds) for name, seconds in json.loads(path.read_text(encoding="utf-8"))["durasi_detik"].items()}


def parse_durations(log: str) -> dict[str, float]:
    """Ambil baris `MODUL_DURASI <detik> <modul>` dari log CI (awalan job dan waktu diabaikan)."""
    return {name: float(seconds) for seconds, name in re.findall(r"MODUL_DURASI (\d+\.\d+) (test_\w+\.py)", log)}


def write_durations(source: str, durations: dict[str, float]) -> None:
    payload: dict[str, Any] = {"sumber": source, "tanggal": date.today().isoformat(), "durasi_detik": dict(sorted(durations.items()))}
    DURATIONS_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def durations_from_run(run_id: int) -> int:
    """Tulis ulang DURATIONS_FILE dari log run CI (butuh `gh` yang sudah masuk)."""
    log: str = subprocess.run(["gh", "run", "view", str(run_id), "--log"], capture_output=True, text=True, encoding="utf-8", errors="replace", check=True, cwd=_APP_DIR, env=_CALLER_ENV).stdout
    durations: dict[str, float] = parse_durations(log)
    missing: list[str] = sorted(p.name for p in _APP_DIR.glob("test_*.py") if p.name not in durations)
    if len(missing) > len(durations):
        print(f"Log run {run_id} hanya memuat {len(durations)} modul; berkas tidak diubah.", file=sys.stderr)
        return 1
    write_durations(f"run_offline_tests.py --durations-from-run {run_id} (MODUL_DURASI dari log CI windows-latest)", durations)
    print(f"Tulis {len(durations)} durasi ke {DURATIONS_FILE}; tanpa catatan: {', '.join(missing) or '-'}")
    return 0


def select_shard(paths: list[Path], shard: tuple[int, int], durations: dict[str, float] | None = None) -> list[Path]:
    """Greedy berimbang: modul terberat masuk ke shard dengan total durasi paling ringan.

    Gabungan semua shard = daftar penuh tanpa duplikat. Modul tanpa durasi memakai rata-rata durasi yang diketahui (median terlalu kecil: sebarannya miring).
    Urutan deterministik (durasi menurun, lalu nama), sehingga tiap proses CI menghitung pembagian yang sama.
    """
    index, count = shard
    durations = load_durations() if durations is None else durations
    known: list[float] = [durations[p.name] for p in paths if p.name in durations]
    fallback: float = statistics.fmean(known) if known else 1.0
    missing: list[str] = [p.name for p in paths if p.name not in durations]
    if missing:
        print(f"peringatan: {len(missing)} modul tanpa durasi, pakai rata-rata {fallback:.2f}s: {', '.join(missing)}", file=sys.stderr)
    weight: dict[str, float] = {p.name: durations.get(p.name, fallback) for p in paths}
    loads: list[float] = [0.0] * count
    bins: list[list[Path]] = [[] for _ in range(count)]
    for path in sorted(paths, key=lambda p: (-weight[p.name], p.name)):
        target: int = min(range(count), key=lambda i: (loads[i], i))
        loads[target] += weight[path.name]
        bins[target].append(path)
    return sorted(bins[index - 1], key=lambda p: p.name)


class TimedSuite(unittest.TestSuite):
    """Suite satu modul yang mencatat waktu jalannya ke `timings` (kalibrasi durasi dari log CI)."""

    def __init__(self, name: str, inner: unittest.TestSuite, timings: dict[str, float]) -> None:
        super().__init__([inner])
        self.name: str = name
        self.timings: dict[str, float] = timings

    def run(self, result: unittest.TestResult, debug: bool = False) -> unittest.TestResult:
        start: float = time.perf_counter()
        super().run(result, debug)
        self.timings[self.name] = time.perf_counter() - start
        return result


def record_durations(paths: list[Path]) -> int:
    """Ukur waktu tiap modul (tanpa sharding, satu proses seperti CI) lalu tulis ulang DURATIONS_FILE."""
    loader: unittest.TestLoader = unittest.TestLoader()
    durations: dict[str, float] = {}
    failures: int = 0
    guard: NetworkGuard = NetworkGuard()
    with guard.active():
        for path in paths:
            start: float = time.perf_counter()
            try:
                suite: unittest.TestSuite = module_suite(importlib.import_module(path.stem), loader)
            except Exception as error:
                suite = unittest.TestSuite([import_error_test(path.stem, error)])
            result: unittest.TestResult = unittest.TextTestRunner(stream=sys.stdout, verbosity=0).run(suite)
            durations[path.name] = round(time.perf_counter() - start, 2)
            failures += len(result.failures) + len(result.errors)
            print(f"{durations[path.name]:8.2f}s {path.name}", flush=True)
    write_durations(f"run_offline_tests.py --record-durations, lokal Windows, Python {sys.version.split()[0]}, wall time per modul", durations)
    print(f"Tulis {len(durations)} durasi ke {DURATIONS_FILE}; test gagal/error={failures}")
    shutil.rmtree(_OFFLINE_DATA_DIR, ignore_errors=True)
    return 0 if failures == 0 and not guard.attempts else 1


def main(argv: list[str] | None = None) -> int:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reverse", action="store_true", help="Balik urutan modul test.")
    parser.add_argument("-k", default="", metavar="substring", help="Filter nama modul test.")
    parser.add_argument(
        "--shard",
        type=parse_shard,
        default=(1, 1),
        metavar="I/N",
        help="Jalankan shard ke-I dari N (greedy berimbang menurut durasi di test_durations.json).",
    )
    parser.add_argument(
        "--record-durations",
        action="store_true",
        help="Ukur durasi tiap modul (abaikan --shard) lalu tulis ulang test_durations.json.",
    )
    parser.add_argument("--durations-from-run", type=int, metavar="RUN_ID", help="Tulis ulang test_durations.json dari log run CI, tanpa menjalankan tes.")
    parser.add_argument(
        "--strict-network",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Gagalkan suite bila ada upaya koneksi keluar (non-loopback atau lewat proksi mati). Bawaan: aktif; --no-strict-network hanya melaporkan.",
    )
    arguments: argparse.Namespace = parser.parse_args(argv)
    if arguments.durations_from_run:
        return durations_from_run(arguments.durations_from_run)
    problems: list[str] = stale_venv_problems()
    if problems:
        print("venv basi: jalankan pip install -r requirements.txt", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 2
    import secret_store

    secret_store.set_backend(secret_store.MemoryBackend())  # tes tidak menyentuh Credential Manager
    directory: Path = Path(__file__).resolve().parent
    paths: list[Path] = sorted(
        (path for path in directory.glob("test_*.py") if arguments.k in path.stem),
        reverse=arguments.reverse,
    )
    if not paths:
        parser.error("Tidak ada modul test yang cocok dengan filter.")
    if arguments.record_durations:
        return record_durations(paths)
    paths = select_shard(paths, arguments.shard)
    if not paths:
        parser.error("Shard ini kosong: jumlah shard melebihi jumlah modul.")

    # Di CI suite pernah macet tanpa keluaran (Fase 12). Penjaga per tes: satu tes yang diam lebih dari batas
    # dicetak namanya beserta jejak semua thread, lalu proses keluar. Batas total suite tidak dipakai: suite
    # penuh makan ±11 menit di mesin diam dan ±18-21 menit di runner yang dipakai bersama (T4), jadi batas 20 menit
    # menembak suite yang sehat. Tes terlama ±10 detik, batas 300 detik pasti macet. Nonaktif di luar CI.
    runner_class: type[unittest.TextTestRunner] = type(
        "GuardedRunner", (unittest.TextTestRunner,), {"resultclass": GuardedResult if os.environ.get("CI") else NamedResult}
    )

    loader: unittest.TestLoader = unittest.TestLoader()
    suite: unittest.TestSuite = unittest.TestSuite()
    guard: NetworkGuard = NetworkGuard()
    timings: dict[str, float] = {}
    with guard.active():
        for path in paths:
            try:
                module: ModuleType = importlib.import_module(path.stem)
                inner: unittest.TestSuite = module_suite(module, loader)
            except Exception as error:
                inner = unittest.TestSuite([import_error_test(path.stem, error)])
            suite.addTest(TimedSuite(path.name, inner, timings))
        result: unittest.TestResult = runner_class(
            stream=sys.stdout, verbosity=1, durations=25  # 25 tes terlambat di akhir log CI
        ).run(suite)
    # Format tetap untuk diambil dari log CI: MODUL_DURASI <detik> <modul>.
    for name, seconds in sorted(timings.items()):
        print(f"MODUL_DURASI {seconds:.2f} {name}")
    for name, seconds in sorted(timings.items(), key=lambda item: -item[1])[:25]:
        print(f"MODUL_TERLAMBAT {seconds:.2f} {name}")

    print(
        f"Ringkasan: modul={len(paths)}, test={result.testsRun}, "
        f"failure={len(result.failures)}, error={len(result.errors)}, skip={len(result.skipped)}"
    )
    print(f"Upaya koneksi keluar: {sum(guard.attempts.values())} (non-loopback diblokir: {guard.blocked_connections})")
    for caller, count in guard.attempts.most_common():
        print(f"  {count}x {caller}")
    shutil.rmtree(_OFFLINE_DATA_DIR, ignore_errors=True)
    network_failed: bool = arguments.strict_network and bool(guard.attempts)
    return 0 if result.wasSuccessful() and not network_failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
