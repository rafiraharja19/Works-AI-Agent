"""Browser asli untuk agent (15.7-a, 19.10a): Edge/Chrome dengan profil Works terpisah, dikendalikan lewat server MCP Playwright (plugin ``playwright``) memakai CDP.

* Mati bawaan (``app_settings['browser']``). Saat mati, semua tool browser ditolak dan Edge tidak berjalan. Dinyalakan dan diatur lewat Settings ATAU lewat chat (tool ``browser_manage``, selalu kartu).
* **Izin situs tanpa GUI (19.10a).** Situs di daftar tetap (``sites``) dibuka tanpa kartu di mode ``works``. Situs lain minta kartu "Open <situs>" dengan pilihan sekali ini atau "izinkan situs ini untuk
  percakapan ini" (``approval_policy.grant_browser_host``, sampai aplikasi ditutup atau browser dimatikan). Izin sesi selalu PER SITUS, tidak pernah per tool; tool berbahaya (``evaluate``,
  ``run_code``, unggah berkas, ...) SELALU minta kartu dan tidak menawarkan izin sesi.
* **Mode.** ``works`` (profil terpisah, perilaku 15.7): situs yang diizinkan berjalan tanpa kartu. ``personal`` (profil harian pengguna, tersedia di 19.10b): SEMUA aksi yang mengubah halaman
  (navigasi, klik, ketik, isi formulir, ...) selalu kartu, juga di situs yang sudah diizinkan; hanya membaca (snapshot, screenshot, console) yang bebas di situs yang diizinkan.
* Mengetik ke kolom kata sandi lewat tool browser ditolak (``use_vault``): kredensial hanya lewat ``vault_fill``.
* Setiap hasil tool dibaca: bila halaman yang terbuka ternyata berada di situs yang tidak diizinkan (tautan, pengalihan), hasilnya diganti penolakan dan browser
  dikembalikan ke ``about:blank``. Kartu yang disetujui hanya membebaskan SATU panggilan itu (``allow_host``). ``--allowed-origins`` Playwright TIDAK dipakai karena bukan batas keamanan.
* Profil mode ``works`` ada di ``<data>/browser-profile`` (bukan profil harian pengguna). Port CDP hanya 127.0.0.1.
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

import run_context
import vault
from store import db

logger = logging.getLogger(__name__)

SERVER_ID = "playwright-browser"
SETTING_KEY = "browser"
DEFAULT_PORT = 9333
MAX_SITES = 50
MODES = ("works", "personal")
DEFAULT_MODE = "works"
PERSONAL_AVAILABLE = False  # mode ``personal`` (profil harian lewat ekstensi) baru ada di 19.10b
ALWAYS_ASK = frozenset({"browser_evaluate", "browser_run_code_unsafe", "browser_file_upload", "browser_drop", "browser_handle_dialog", "browser_network_request"})  # network_request bisa membaca isi permintaan (kata sandi yang dikirim)
NAVIGATE_TOOLS = frozenset({"browser_navigate"})
# Hanya membaca halaman. Semua tool lain (termasuk yang belum dikenal) dianggap mengubah dan, di mode ``personal``, selalu minta kartu.
READ_ONLY_TOOLS = frozenset({"browser_snapshot", "browser_take_screenshot", "browser_console_messages", "browser_network_requests", "browser_wait_for", "browser_resize"})
PROBE_EXEMPT = frozenset({"browser_tabs", "browser_close", "browser_resize", "browser_console_messages", "browser_network_requests", "browser_network_request"})
BLANK = "about:blank"
PAGE_URL_RE = re.compile(r"Page URL:\s*(\S+)")
TAB_URL_RE = re.compile(r"\(current\)[^\n]*?\(((?:https?://|about:)[^)\s]*)\)")
PASSWORD_RE = re.compile(r"password|passwd|kata\s*sandi|\bsandi\b", re.IGNORECASE)
EDGE_PATHS = (
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
)
VERBS = {
    "browser_click": "Click",
    "browser_type": "Type into",
    "browser_fill_form": "Fill in a form",
    "browser_select_option": "Choose an option",
    "browser_press_key": "Press a key",
    "browser_drag": "Drag",
    "browser_hover": "Hover over",
    "browser_navigate": "Open",
    "browser_navigate_back": "Go back",
    "browser_close": "Close the page",
    "browser_file_upload": "Upload a file",
    "browser_handle_dialog": "Answer a dialog",
    "browser_evaluate": "Run a script in the page",
    "browser_run_code_unsafe": "Run code in the page",
    "browser_network_request": "Read a network request",
}
TEXT_CLIP = 200

_lock = threading.RLock()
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


class BrowserError(Exception):
    """Pengaturan browser ditolak. ``status`` dan ``code`` dipetakan router ke respons API; ``str`` aman ditampilkan."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code = status, code


# --- pengaturan ----------------------------------------------------------------------------------------------------


def get_settings() -> dict[str, Any]:
    settings: dict[str, Any] = {"enabled": False, "sites": [], "mode": DEFAULT_MODE}
    rows = db.rows("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if rows:
        try:
            stored = json.loads(rows[0]["value"])
            settings["enabled"] = stored.get("enabled") is True
            settings["sites"] = [site for site in stored.get("sites", []) if isinstance(site, str)]
            if stored.get("mode") in MODES:
                settings["mode"] = stored["mode"]
        except (ValueError, AttributeError, TypeError):
            pass
    return settings


def update_settings(*, enabled: Optional[bool] = None, sites: Optional[list[str]] = None, mode: Optional[str] = None) -> dict[str, Any]:
    current = get_settings()
    if enabled is not None:
        if not isinstance(enabled, bool):
            raise vault.VaultError("bad_value", "enabled must be true or false")
        current["enabled"] = enabled
    if sites is not None:
        if not isinstance(sites, list) or len(sites) > MAX_SITES:
            raise vault.VaultError("bad_sites", f"The site list holds at most {MAX_SITES} sites.")
        current["sites"] = sorted({vault.normalize_domain(site) for site in sites})
    if mode is not None:
        if mode not in MODES:
            raise vault.VaultError("bad_mode", "mode must be 'works' or 'personal'")
        current["mode"] = mode
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps(current), db.now_iso()),
    )
    if not current["enabled"]:
        reset_session()
    return current


def reset_session() -> None:
    """Halaman terakhir dan izin situs per percakapan dilupakan (browser dimatikan atau dimulai ulang)."""
    global _current_url
    with _lock:
        _current_url = None
    import approval_policy

    approval_policy.clear_browser_grants()


# --- situs ---------------------------------------------------------------------------------------------------------


def host_of(url: str) -> str:
    return (urlsplit(str(url or "")).hostname or "").lower()


def site_allowed(host: str) -> bool:
    """Situs ada di daftar tetap, atau diizinkan untuk percakapan yang sedang berjalan lewat kartu (``grant_browser_host``)."""
    if not host:
        return False
    if any(vault.host_matches(host, site) for site in get_settings()["sites"]):
        return True
    import approval_policy

    return approval_policy.browser_host_granted(run_context.current().conversation_id, host)


def current_url() -> Optional[str]:
    with _lock:
        return _current_url


# --- keputusan sebelum tool dijalankan --------------------------------------------------------------------------------


def _is_read(tool: str, arguments: dict[str, Any]) -> bool:
    return tool in READ_ONLY_TOOLS or (tool == "browser_tabs" and arguments.get("action") == "list")


def _is_navigation(tool: str, arguments: dict[str, Any]) -> bool:
    return tool in NAVIGATE_TOOLS or (tool == "browser_tabs" and arguments.get("action") == "new" and bool(arguments.get("url")))


def mode_label(mode: str) -> str:
    return "Your browser (daily profile)" if mode == "personal" else "Works browser (separate profile)"


def _clip(value: Any) -> str:
    text = str(value if value is not None else "")
    return text if len(text) <= TEXT_CLIP else text[:TEXT_CLIP] + "…"


def _password_target(tool: str, arguments: dict[str, Any]) -> bool:
    """Tool pengetikan yang menyasar kolom kata sandi (dari deskripsi elemen/nama kolom yang diberikan model)."""
    if tool == "browser_type":
        return bool(PASSWORD_RE.search(str(arguments.get("element") or "")))
    if tool == "browser_fill_form":
        fields = arguments.get("fields")
        if isinstance(fields, list):
            return any(isinstance(field, dict) and PASSWORD_RE.search(" ".join(str(field.get(key) or "") for key in ("name", "element", "label", "description"))) for field in fields)
    return False


def describe(tool: str, arguments: dict[str, Any], host: str, mode: str) -> str:
    """Isi kartu browser: mode, situs, aksi, sasaran, dan teks yang akan diketik. Satu-satunya tempat pemilik melihat apa yang akan terjadi."""
    action = VERBS.get(tool) or ("Use the browser" if not tool.startswith("browser_") else tool[len("browser_"):].replace("_", " ").capitalize())
    if tool == "browser_tabs":
        action = {"new": "Open a tab", "close": "Close a tab", "select": "Switch tab", "list": "List tabs"}.get(str(arguments.get("action")), "Manage tabs")
    lines = [f"Browser: {mode_label(mode)}", f"Site: {host or 'the open page'}", f"Action: {action}"]
    target = arguments.get("element") or arguments.get("url")
    if target:
        lines.append(f"Target: {_clip(target)}")
    if arguments.get("text") is not None:
        lines.append(f"Text to type: {_clip(arguments.get('text'))}" + (" (then Enter)" if arguments.get("submit") else ""))
    if arguments.get("key"):
        lines.append(f"Key: {_clip(arguments.get('key'))}")
    if arguments.get("values"):
        lines.append(f"Option: {_clip(arguments.get('values'))}")
    fields = arguments.get("fields")
    if isinstance(fields, list):
        for field in fields[:8]:
            if isinstance(field, dict):
                lines.append(f"Field {_clip(field.get('name') or field.get('element') or '?')}: {_clip(field.get('value'))}")
    return "\n".join(lines)


def plan(tool: str, arguments: dict[str, Any]) -> Decision:
    """Boleh jalan tanpa kartu (``auto``), butuh kartu (``ask``), atau ditolak (``deny``)."""
    settings = get_settings()
    if not settings["enabled"]:
        return Decision("deny", code="browser_disabled", message="The Works browser is turned off. The owner can turn it on in Settings > Browser & vault, or by asking in chat (it needs a confirmation card).")
    arguments = arguments if isinstance(arguments, dict) else {}
    mode = settings["mode"]
    personal = mode == "personal"
    if tool in ALWAYS_ASK:
        return Decision("ask", summary=f"Run browser tool {tool}", message="This tool can read or change anything on the page, so it always asks.")
    if _password_target(tool, arguments):
        return Decision("deny", code="use_vault", message="Typing into a password field is not allowed through the browser tool. Ask the user to save the login in the vault and use vault_fill, or let the user type it.")
    if _is_navigation(tool, arguments):
        url = str(arguments.get("url") or "")
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            if url.strip().lower() == BLANK:
                return Decision("auto", host="")
            return Decision("deny", code="bad_url", message="Only http and https pages can be opened in the Works browser.")
        host = parts.hostname.lower()
        known = site_allowed(host)
        if known and not personal:
            return Decision("auto", host=host)
        where = "your browser" if personal else "the Works browser"
        note = f"{host} is on the allowed sites list, but every action in your browser asks." if known else f"{host} is not allowed yet."
        return Decision("ask", host=host, summary=f"Open {host} in {where}", message=note + "\n" + describe(tool, arguments, host, mode))
    page = current_url()
    host = host_of(page or "")
    if _is_read(tool, arguments):
        if not host or site_allowed(host):
            return Decision("auto", host=host)
        return Decision("ask", host=host, summary=f"Read the page on {host} in {'your browser' if personal else 'the Works browser'}", message=f"The open page ({host}) is not allowed yet.\n" + describe(tool, arguments, host, mode))
    if personal:  # mode profil harian: setiap aksi yang mengubah halaman selalu kartu, juga di situs yang sudah diizinkan
        verb = VERBS.get(tool, "Use the page")
        return Decision("ask", host=host, summary=f"{verb} on {host or 'the open page'} in your browser", message="Every change in your browser asks.\n" + describe(tool, arguments, host, mode))
    if not host or site_allowed(host):  # halaman kosong atau situs yang diizinkan
        return Decision("auto", host=host)
    return Decision("ask", host=host, summary=f"Use the page on {host} in the Works browser", message=f"The open page ({host}) is not allowed yet.\n" + describe(tool, arguments, host, mode))


def grant_host_for(tool: str, arguments: dict[str, Any]) -> str:
    """Situs yang boleh diizinkan untuk percakapan ini dari kartu browser ini; "" bila kartunya tidak boleh menawarkan izin sesi
    (tool berbahaya, atau aksi yang mengubah di mode ``personal``). Dihitung ulang saat kartu dibuat dan saat dijawab."""
    settings = get_settings()
    arguments = arguments if isinstance(arguments, dict) else {}
    if not settings["enabled"] or tool in ALWAYS_ASK:
        return ""
    if _is_navigation(tool, arguments):
        host = host_of(str(arguments.get("url") or ""))
        return host if host and not site_allowed(host) else ""
    if settings["mode"] == "personal" and not _is_read(tool, arguments):
        return ""
    host = host_of(current_url() or "")
    return host if host and not site_allowed(host) else ""


# --- hasil tool ----------------------------------------------------------------------------------------------------


def _text_of(result: dict[str, Any]) -> str:
    content = result.get("content")
    return content if isinstance(content, str) else ""


def page_url_in(result: dict[str, Any]) -> Optional[str]:
    text = _text_of(result)
    match = PAGE_URL_RE.search(text)
    return match.group(1) if match else None


def after(tool: str, result: dict[str, Any], *, navigate_back: Any = None, probe: Any = None, allow_host: str = "") -> dict[str, Any]:
    """Catat halaman terakhir dan tolak hasil bila halaman ada di situs yang tidak diizinkan. ``navigate_back`` = fungsi tanpa argumen untuk menutup halaman itu.
    ``probe`` = fungsi tanpa argumen yang membaca alamat halaman dari browser; dipakai bila hasil tool tidak memuat alamat (mis. galat waktu habis setelah klik).
    ``allow_host`` = situs yang baru saja disetujui lewat kartu untuk panggilan INI saja (tidak diingat untuk panggilan berikutnya)."""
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
    if host and host != allow_host and not site_allowed(host):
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

    import approval_policy

    connected = any(item["id"] == SERVER_ID and item["connected"] for item in manager.status())
    return {**settings, "running": running(), "installed": find_browser() is not None, "plugin_connected": connected, "port": port(), "session_sites": approval_policy.browser_granted_hosts(), "personal_available": PERSONAL_AVAILABLE}


# --- mengubah pengaturan (Settings dan chat memakai jalur yang sama) ----------------------------------------------


def _reconnect(enabled: bool) -> bool:
    """Server MCP Playwright disambung ulang agar memakai (atau berhenti memakai) browser Works."""
    from mcp_manager import manager

    manager.disconnect(SERVER_ID)
    if not enabled:
        return True
    return bool(manager.connect(SERVER_ID))


def _audit(summary: str, detail: dict, actor: str = "user") -> None:
    try:
        from store import audit

        audit.record("browser_settings", "write", "approved", summary=summary, detail=detail, actor=actor)
    except Exception:  # noqa: BLE001
        pass


def apply_settings(
    *,
    enabled: Optional[bool] = None,
    sites: Optional[list[str]] = None,
    mode: Optional[str] = None,
    add_sites: Optional[list[str]] = None,
    remove_sites: Optional[list[str]] = None,
    actor: str = "user",
) -> dict[str, Any]:
    """Terapkan perubahan pengaturan: menyalakan/mematikan browser (mulai, tunggu siap, sambung ulang server MCP, kembalikan bila gagal), daftar situs, dan mode. Melempar ``BrowserError``."""
    current = get_settings()
    was = current["enabled"]
    if mode == "personal" and not PERSONAL_AVAILABLE:
        raise BrowserError(409, "personal_mode_unavailable", "The daily-profile mode is not available in this version yet.")
    if mode is not None and mode not in MODES:
        raise BrowserError(400, "bad_mode", "mode must be 'works' or 'personal'")
    final_sites = sites
    if add_sites or remove_sites:
        try:
            base = list(sites if sites is not None else current["sites"])
            removed = {vault.normalize_domain(site) for site in remove_sites or []}
            final_sites = [site for site in base if vault.normalize_domain(site) not in removed] + list(add_sites or [])
        except vault.VaultError as exc:
            raise BrowserError(400, exc.code, str(exc)) from None
    if enabled is True and not was and find_browser() is None:
        raise BrowserError(409, "browser_not_found", "Microsoft Edge or Google Chrome was not found on this computer.")
    try:
        settings = update_settings(enabled=enabled, sites=final_sites, mode=mode)
    except vault.VaultError as exc:
        raise BrowserError(400, exc.code, str(exc)) from None
    if enabled is True and not was:
        if not start() or not wait_ready():
            update_settings(enabled=False)
            stop()
            raise BrowserError(409, "browser_start_failed", "The browser could not be started. Close other windows that use the same profile and try again.")
        _reconnect(True)
    elif enabled is False and was:
        stop()
        _reconnect(False)
    _audit("ubah pengaturan browser", {"enabled": settings["enabled"], "sites": settings["sites"], "mode": settings["mode"]}, actor)
    return settings
