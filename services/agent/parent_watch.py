"""Anti-yatim: bila backend dinyalakan oleh aplikasi desktop (``WORKS_PARENT_PID``), ia keluar sendiri saat proses induk mati.

Electron yang mati mendadak (crash, dimatikan dari Task Manager, listrik padam) tidak sempat mematikan anaknya; tanpa ini backend
tetap hidup tanpa jendela, memegang port, kunci database, dan server MCP anak. Pemeriksaan murah: satu panggilan OS per interval.
"""

from __future__ import annotations

import logging
import os
import sys
import threading
from typing import Callable, Optional

from pid_alive import parent_alive

logger = logging.getLogger(__name__)

CHECK_INTERVAL_SECONDS = 2.0
ENV_NAME = "WORKS_PARENT_PID"


def _exit_now() -> None:
    logger.warning("proses induk (aplikasi desktop) sudah tidak ada; backend berhenti")
    try:
        from store import db

        db.close()
    except Exception:  # noqa: BLE001 - keluar tetap harus terjadi
        pass
    os._exit(0)


def watch(pid: int, on_dead: Callable[[], None] = _exit_now, interval: float = CHECK_INTERVAL_SECONDS) -> threading.Event:
    """Mulai thread latar yang memanggil ``on_dead`` sekali bila ``pid`` mati. Mengembalikan event penghenti."""
    stop = threading.Event()

    def loop() -> None:
        while not stop.wait(interval):
            if not parent_alive(pid):
                on_dead()
                return

    threading.Thread(target=loop, name="parent-watch", daemon=True).start()
    return stop


def start_from_env(on_dead: Callable[[], None] = _exit_now, interval: float = CHECK_INTERVAL_SECONDS) -> Optional[threading.Event]:
    """Aktif hanya bila ``WORKS_PARENT_PID`` berisi PID valid yang saat ini hidup (mencegah backend langsung mati karena nilai basi)."""
    raw = (os.getenv(ENV_NAME) or "").strip()
    if not raw.isdigit():
        return None
    pid = int(raw)
    if pid == os.getpid() or not parent_alive(pid):
        logger.warning("%s=%s tidak valid atau sudah mati; pemantauan induk dimatikan", ENV_NAME, raw)
        return None
    return watch(pid, on_dead, interval)
