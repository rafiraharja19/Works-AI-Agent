"""Titik masuk proses anak supervisor (Fase 12, D10): `python -m supervisor.process`, dimulai oleh `supervisor.host.WorkerHost`.

Memproses antrean permintaan skill (`skill_worker.process_one`) sampai proses induk (backend) mati atau anak dihentikan. Tidak membuka
port dan tidak menerima perintah selain berkas pembangun (`supervisor.wake`) yang menyuruhnya memeriksa antrean sekarang.
"""

from __future__ import annotations

import logging
import os
import sys
import time
from pathlib import Path
from typing import Optional

logger = logging.getLogger("supervisor.process")

TICK_SECONDS = 0.5


def _mtime(path: Path) -> Optional[float]:
    try:
        return path.stat().st_mtime
    except OSError:
        return None


def run(stop_after: Optional[int] = None) -> int:
    """Loop utama. `stop_after` (hanya untuk uji) = berhenti setelah sekian iterasi."""
    import parent_watch
    from supervisor import host, skill_worker

    parent_watch.start_from_env()  # mati bersama backend, juga saat backend mati mendadak
    wake = host.wake_path()
    seen = _mtime(wake)
    logger.info("worker supervisor mulai (pid %s)", os.getpid())
    iterations = 0
    while stop_after is None or iterations < stop_after:
        iterations += 1
        try:
            handled = skill_worker.process_one(fixer=skill_worker.default_fixer())
        except Exception as exc:  # noqa: BLE001 - satu permintaan bermasalah tidak boleh mematikan worker
            logger.warning("worker skill: %s", type(exc).__name__)
            handled = None
        deadline = time.monotonic() + (1.0 if handled else skill_worker.POLL_SECONDS)
        while time.monotonic() < deadline:
            time.sleep(TICK_SECONDS)
            current = _mtime(wake)
            if current != seen:
                seen = current
                break
    return 0


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    return run()


if __name__ == "__main__":
    sys.exit(main())
