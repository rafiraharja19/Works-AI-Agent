"""Browser asli untuk agent (15.7-a): Edge/Chrome dengan profil Works terpisah, dikendalikan lewat server MCP Playwright (plugin ``playwright``) memakai CDP.

* Mati bawaan (``app_settings['browser']``). Saat mati, semua tool browser ditolak dan Edge tidak berjalan.
* Izin per situs: situs di daftar putih (Settings > Browser & vault) dibuka tanpa kartu; situs lain minta kartu persetujuan. Persetujuan satu kartu berlaku
  untuk situs itu sampai browser dimatikan (``session_sites``). Tool berbahaya (``evaluate``, ``run_code``, unggah berkas, ...) SELALU minta kartu.
* Setiap hasil tool dibaca: bila halaman yang terbuka ternyata berada di situs yang tidak diizinkan (tautan, pengalihan), hasilnya diganti penolakan dan browser
  dikembalikan ke ``about:blank``. ``--allowed-origins`` Playwright TIDAK dipakai karena bukan batas keamanan (tidak menjangkau pengalihan).
* Profil browser ada di ``<data>/browser-profile`` (bukan profil harian pengguna). Port CDP hanya 127.0.0.1.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlsplit

import vault
from store import db

logger = logging.getLogger(__name__)

SERVER_ID = "playwright-browser"
SETTING_KEY = "browser"
DEFAULT_PORT = 9333
MAX_SITES = 50
ALWAYS_ASK = frozenset({"browser_evaluate", "browser_run_code_unsafe", "browser_file_upload", "browser_drop", "browser_handle_dialog", "browser_network_request"})  # network_request bisa membaca isi permintaan (kata sandi yang dikirim)
NAVIGATE_TOOLS = frozenset({"browser_navigate"})
PROBE_EXEMPT = frozenset({"browser_tabs", "browser_close", "browser_resize", "browser_console_messages", "browser_network_requests", "browser_network_request"})
BLANK = "about:blank"
PAGE_URL_RE = re.compile(r"Page URL:\s*(\S+)")
TAB_URL_RE = re.compile(r"\(current\)[^\n]*?\(((?:https?://|about:)[^)\s]*)\)")
EDGE_PATHS = (
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
)

_lock = threading.RLock()
_session_sites: set[str] = set()
_current_url: Optional[str] = None
_process: Optional[subprocess.Popen] = None
_port: Optional[int] = None


@dataclass(frozen=True)
class Decision:
    kind: str  # "auto" | "ask" | "deny"
    host: str = ""
    code: str = ""
    message: str = ""
    summary: str = ""


# --- pengaturan ----------------------------------------------------------------------------------------------------


def get_settings() -> dict[str, Any]:
    settings: dict[str, Any] = {"enabled": False, "sites": []}
    rows = db.rows("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if rows:
        try:
            stored = json.loads(rows[0]["value"])
            settings["enabled"] = stored.get("enabled") is True
            settings["sites"] = [site for site in stored.get("sites", []) if isinstance(site, str)]
        except (ValueError, AttributeError, TypeError):
            pass
    return settings


def update_settings(*, enabled: Optional[bool] = None, sites: Optional[list[str]] = None) -> dict[str, Any]:
    current = get_settings()
    if enabled is not None:
        if not isinstance(enabled, bool):
            raise vault.VaultError("bad_value", "enabled must be true or false")
        current["enabled"] = enabled
    if sites is not None:
        if not isinstance(sites, list) or len(sites) > MAX_SITES:
            raise vault.VaultError("bad_sites", f"The site list holds at most {MAX_SITES} sites.")
        current["sites"] = sorted({vault.normalize_domain(site) for site in sites})
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps(current), db.now_iso()),
    )
    if not current["enabled"]:
        reset_session()
    return current


def reset_session() -> None:
    """Izin sementara dan halaman terakhir dilupakan (browser dimatikan atau dimulai ulang)."""
    global _current_url
    with _lock:
        _session_sites.clear()
        _current_url = None


# --- situs ---------------------------------------------------------------------------------------------------------


def host_of(url: str) -> str:
    return (urlsplit(str(url or "")).hostname or "").lower()


def site_allowed(host: str) -> bool:
    if not host:
        return False
    with _lock:
        extra = set(_session_sites)
    return any(vault.host_matches(host, site) for site in (*get_settings()["sites"], *extra))


def approve_for_session(url: str) -> None:
    host = host_of(url)
    if host:
        with _lock:
            _session_sites.add(host)


def current_url() -> Optional[str]:
    with _lock:
        return _current_url


# --- keputusan sebelum tool dijalankan --------------------------------------------------------------------------------


def plan(tool: str, arguments: dict[str, Any]) -> Decision:
    """Boleh jalan tanpa kartu (``auto``), butuh kartu (``ask``), atau ditolak (``deny``)."""
    if not get_settings()["enabled"]:
        return Decision("deny", code="browser_disabled", message="The Works browser is turned off. The owner can turn it on in Settings > Browser & vault.")
    if tool in ALWAYS_ASK:
        return Decision("ask", summary=f"Run browser tool {tool}", message="This tool can read or change anything on the page, so it always asks.")
    if tool in NAVIGATE_TOOLS or (tool == "browser_tabs" and arguments.get("action") == "new" and arguments.get("url")):
        url = str(arguments.get("url") or "")
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            if url.strip().lower() == BLANK:
                return Decision("auto", host="")
            return Decision("deny", code="bad_url", message="Only http and https pages can be opened in the Works browser.")
        host = parts.hostname.lower()
        if site_allowed(host):
            return Decision("auto", host=host)
        return Decision("ask", host=host, summary=f"Open {host} in the Works browser", message=f"{host} is not on the allowed sites list.")
    page = current_url()
    host = host_of(page or "")
    if not host or site_allowed(host):  # halaman kosong atau situs yang diizinkan
        return Decision("auto", host=host)
    return Decision("ask", host=host, summary=f"Use the page on {host} in the Works browser", message=f"The open page ({host}) is not on the allowed sites list.")


# --- hasil tool ----------------------------------------------------------------------------------------------------


def _text_of(result: dict[str, Any]) -> str:
    content = result.get("content")
    return content if isinstance(content, str) else ""


def page_url_in(result: dict[str, Any]) -> Optional[str]:
    text = _text_of(result)
    match = PAGE_URL_RE.search(text)
    return match.group(1) if match else None


def after(tool: str, result: dict[str, Any], *, navigate_back: Any = None, probe: Any = None) -> dict[str, Any]:
    """Catat halaman terakhir dan tolak hasil bila halaman ada di situs yang tidak diizinkan. ``navigate_back`` = fungsi tanpa argumen untuk menutup halaman itu.
    ``probe`` = fungsi tanpa argumen yang membaca alamat halaman dari browser; dipakai bila hasil tool tidak memuat alamat (mis. galat waktu habis setelah klik)."""
    global _current_url
    url = page_url_in(result)
    if not url and probe is not None and tool not in PROBE_EXEMPT:
        try:
            url = probe()
        except Exception:  # noqa: BLE001 - tanpa alamat tidak ada yang bisa diputuskan; hasil galat tidak memuat isi halaman
            url = None
    if not url:
        return result
    host = host_of(url)
    if host and not site_allowed(host):
        if navigate_back is not None:
            try:
                navigate_back()
            except Exception:  # noqa: BLE001 - gagal kembali ke halaman kosong tidak boleh membocorkan isi halaman
                logger.warning("browser tidak bisa kembali ke halaman kosong")
        with _lock:
            _current_url = BLANK
        return {"error": "site_not_allowed", "message": f"The page moved to {host}, which is not on the allowed sites list. Its content was not shown and the browser went back to a blank page."}
    with _lock:
        _current_url = url
    return result


def parse_current_tab_url(result: dict[str, Any]) -> Optional[str]:
    match = TAB_URL_RE.search(_text_of(result))
    return match.group(1) if match else None


# --- proses browser ------------------------------------------------------------------------------------------------


def _free_port() -> int:
    import socket

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def port() -> int:
    """Port CDP. Bawaan: port acak yang dipilih saat browser dijalankan (proses lokal lain tidak bisa menebaknya); ``WORKS_BROWSER_PORT`` menetapkan port tetap."""
    try:
        override = int(os.getenv("WORKS_BROWSER_PORT", ""))
    except ValueError:
        override = 0
    return override or _port or DEFAULT_PORT


def endpoint() -> str:
    return f"http://127.0.0.1:{port()}"


def find_browser() -> Optional[str]:
    override = os.getenv("WORKS_BROWSER_PATH")
    if override and Path(override).is_file():
        return override
    for candidate in EDGE_PATHS:
        if Path(candidate).is_file():
            return candidate
    return shutil.which("msedge") or shutil.which("chrome")


def profile_dir() -> Path:
    base = os.getenv("WORKS_DATA_DIR")
    root = Path(base) if base else Path(os.getenv("APPDATA", str(Path.home()))) / "Works"
    return root / "browser-profile"


def build_command(executable: str) -> list[str]:
    return [
        executable,
        f"--remote-debugging-port={port()}",
        "--remote-debugging-address=127.0.0.1",
        f"--user-data-dir={profile_dir()}",
        "--no-first-run",
        "--disable-backgrounding-occluded-windows",  # jendela yang tertutup/diminimalkan tidak boleh membekukan rAF (klik Playwright menunggu frame stabil)
        "--disable-renderer-backgrounding",
        "--disable-background-timer-throttling",
        "--no-default-browser-check",
        BLANK,
    ]


def running() -> bool:
    with _lock:
        return _process is not None and _process.poll() is None


def start() -> bool:
    """Jalankan browser terpisah dengan port CDP lokal. Mengembalikan False bila tidak ada Edge/Chrome atau gagal."""
    global _process
    with _lock:
        if running():
            return True
        executable = find_browser()
        if not executable:
            return False
        global _port
        _port = _free_port()
        try:
            profile_dir().mkdir(parents=True, exist_ok=True)
            _process = subprocess.Popen(build_command(executable), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)  # noqa: S603 - argv tetap
        except OSError:
            _process = None
            return False
        reset_session()
        return True


def wait_ready(timeout: float = 15.0) -> bool:
    """Tunggu port CDP menjawab (browser butuh beberapa detik setelah dijalankan)."""
    import time
    import urllib.request

    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(endpoint() + "/json/version", timeout=1.5) as response:  # noqa: S310 - hanya 127.0.0.1
                if response.status == 200:
                    return True
        except Exception:  # noqa: BLE001
            time.sleep(0.4)
    return False


def stop() -> None:
    global _process, _port
    with _lock:
        process, _process = _process, None
        _port = None
    if process is not None and process.poll() is None:
        try:
            process.terminate()
            process.wait(timeout=5)
        except Exception:  # noqa: BLE001
            process.kill()
    reset_session()


def extra_args(args: list[str]) -> list[str]:
    """Argumen server MCP Playwright saat browser Works berjalan: menempel lewat CDP, bukan membuka browser headless sendiri."""
    if not running():
        return list(args)
    kept = [arg for arg in args if arg not in ("--headless", "--isolated")]
    return [*kept, "--cdp-endpoint", endpoint()]


def status() -> dict[str, Any]:
    settings = get_settings()
    from mcp_manager import manager

    connected = any(item["id"] == SERVER_ID and item["connected"] for item in manager.status())
    return {**settings, "running": running(), "installed": find_browser() is not None, "plugin_connected": connected, "port": port(), "session_sites": sorted(_session_sites)}
