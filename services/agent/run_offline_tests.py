"""Jalankan seluruh unit test offline dalam satu proses tanpa layanan nyata."""

from __future__ import annotations

import os
import shutil
import sys
import tempfile
import threading

# Timpa lingkungan pemanggil sebelum mengimpor modul aplikasi atau test.
# Data lokal (DB, files/) tidak boleh menyentuh %APPDATA%\Works milik pengguna selama test.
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
import ipaddress
import socket
import unittest
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from types import ModuleType
from typing import Any
from unittest.mock import patch


class NetworkGuard:
    """Blokir koneksi di luar loopback selama pengumpulan dan eksekusi test."""

    def __init__(self) -> None:
        self.blocked_connections: int = 0

    def check_address(self, address: object) -> None:
        host: object = address[0] if isinstance(address, tuple) and address else None
        if isinstance(host, bytes):
            host = host.decode("ascii", errors="replace")
        if isinstance(host, str):
            if host.lower() == "localhost":
                return
            try:
                if ipaddress.ip_address(host).is_loopback:
                    return
            except ValueError:
                pass
        self.blocked_connections += 1
        raise OSError("jaringan diblokir oleh run_offline_tests")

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


class GuardedResult(unittest.TextTestResult):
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


def select_shard(paths: list[Path], shard: tuple[int, int]) -> list[Path]:
    """Ambil bagian shard dari daftar modul terurut: selang-seling, sehingga gabungan semua shard = daftar penuh."""
    index, count = shard
    return paths[index - 1 :: count]


def main(argv: list[str] | None = None) -> int:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reverse", action="store_true", help="Balik urutan modul test.")
    parser.add_argument("-k", default="", metavar="substring", help="Filter nama modul test.")
    parser.add_argument(
        "--shard",
        type=parse_shard,
        default=(1, 1),
        metavar="I/N",
        help="Jalankan shard ke-I dari N (selang-seling atas modul terurut); CI memakai 1/2 dan 2/2.",
    )
    arguments: argparse.Namespace = parser.parse_args(argv)
    directory: Path = Path(__file__).resolve().parent
    paths: list[Path] = sorted(
        (path for path in directory.glob("test_*.py") if arguments.k in path.stem),
        reverse=arguments.reverse,
    )
    paths = select_shard(paths, arguments.shard)
    if not paths:
        parser.error("Tidak ada modul test yang cocok dengan filter.")

    # Di CI suite pernah macet tanpa keluaran (Fase 12). Penjaga per tes: satu tes yang diam lebih dari batas
    # dicetak namanya beserta jejak semua thread, lalu proses keluar. Batas total suite tidak dipakai: suite
    # penuh makan ±11 menit di mesin diam dan ±18-21 menit di runner yang dipakai bersama (T4), jadi batas 20 menit
    # menembak suite yang sehat. Tes terlama ±10 detik, batas 300 detik pasti macet. Nonaktif di luar CI.
    runner_class: type[unittest.TextTestRunner] = unittest.TextTestRunner
    if os.environ.get("CI"):
        runner_class = type("GuardedRunner", (unittest.TextTestRunner,), {"resultclass": GuardedResult})

    loader: unittest.TestLoader = unittest.TestLoader()
    suite: unittest.TestSuite = unittest.TestSuite()
    guard: NetworkGuard = NetworkGuard()
    with guard.active():
        for path in paths:
            try:
                module: ModuleType = importlib.import_module(path.stem)
                suite.addTests(module_suite(module, loader))
            except Exception as error:
                suite.addTest(import_error_test(path.stem, error))
        result: unittest.TestResult = runner_class(
            stream=sys.stdout, verbosity=1
        ).run(suite)

    print(
        f"Ringkasan: modul={len(paths)}, test={result.testsRun}, "
        f"failure={len(result.failures)}, error={len(result.errors)}, skip={len(result.skipped)}"
    )
    print(f"Percobaan koneksi non-loopback diblokir: {guard.blocked_connections}")
    shutil.rmtree(_OFFLINE_DATA_DIR, ignore_errors=True)
    return 0 if result.wasSuccessful() and guard.blocked_connections == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
