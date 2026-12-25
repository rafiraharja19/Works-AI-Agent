"""Browser asli untuk agent (15.7-a, 19.10a): Edge/Chrome dengan profil Works terpisah, dikendalikan lewat server MCP Playwright (plugin ``playwright``) memakai CDP.

* Mati bawaan (``app_settings['browser']``). Saat mati, semua tool browser ditolak dan Edge tidak berjalan. Dinyalakan dan diatur lewat Settings ATAU lewat chat (tool ``browser_manage``, selalu kartu).
* **Izin situs tanpa GUI (19.10a).** Situs di daftar tetap (``sites``) dibuka tanpa kartu di mode ``works``. Situs lain minta kartu "Open <situs>" dengan pilihan sekali ini atau "izinkan situs ini untuk
  percakapan ini" (``approval_policy.grant_browser_host``, sampai aplikasi ditutup atau browser dimatikan). Izin sesi selalu PER SITUS, tidak pernah per tool; tool berbahaya (``evaluate``,
  ``run_code``, unggah berkas, ...) SELALU minta kartu dan tidak menawarkan izin sesi.
* **Mode.** ``works`` (profil terpisah, perilaku 15.7): situs yang diizinkan berjalan tanpa kartu. ``personal`` (profil harian pengguna, 19.10b): SEMUA aksi yang mengubah halaman
  (navigasi, klik, ketik, isi formulir, ...) selalu kartu, juga di situs yang sudah diizinkan; hanya membaca (snapshot, screenshot, console) yang bebas di situs yang diizinkan.
* Mengetik ke kolom kata sandi lewat tool browser ditolak (``use_vault``): kredensial hanya lewat ``vault_fill``.
* Setiap hasil tool dibaca: bila halaman yang terbuka ternyata berada di situs yang tidak diizinkan (tautan, pengalihan), hasilnya diganti penolakan dan browser
  dikembalikan ke ``about:blank``. Kartu yang disetujui hanya membebaskan SATU panggilan itu (``allow_host``). ``--allowed-origins`` Playwright TIDAK dipakai karena bukan batas keamanan.
* Profil mode ``works`` ada di ``<data>/browser-profile`` (bukan profil harian pengguna). Port CDP hanya 127.0.0.1.
* **Mode ``personal`` (19.10b)** memakai server MCP Playwright dengan ``--extension``: ekstensi "Playwright Extension" milik pengguna di Edge/Chrome HARIAN menerima perintah lewat relay lokal. Works tidak
  meluncurkan atau menutup browser harian, tidak membuka port debugging di profil itu, tidak menyalin profil, dan tidak membaca cookie. Hanya dari desktop dan Telegram; percakapan yang memakainya ditandai
  pribadi sehingga isinya tidak masuk ekstraksi memori otomatis maupun pembelajaran latar.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qsl, unquote, urlsplit
from urllib.request import url2pathname

import executor as executor_module
import permissions
import run_context
import vault
from store import db

logger = logging.getLogger(__name__)

SERVER_ID = "playwright-browser"
SETTING_KEY = "browser"
DEFAULT_PORT = 9333
MAX_SITES = 50
MODES = ("works", "personal", "tab")  # ``tab`` (34.9c): tab agen di dalam Works, partisi terpisah; aturan izin sama dengan ``works``
DEFAULT_MODE = "works"
PERSONAL_AVAILABLE = True  # mode ``personal``: profil harian lewat Playwright Extension (19.10b)
PERSONAL_CHANNELS = frozenset({"desktop", "telegram"})  # web-remote, webhook, dan jadwal tidak boleh memakai profil harian
TOKEN_VARIABLE = "PLAYWRIGHT_MCP_EXTENSION_TOKEN"
PROFILE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$")
PRIVATE_KEY = "browser_private_conversations"
MAX_PRIVATE = 200
EXTENSION_ERROR_RE = re.compile(r"extension|connect\.html|playwright mcp bridge|relay|did not connect|not connected", re.IGNORECASE)
EXTENSION_HELP = (
    "Install the 'Playwright Extension' from the Chrome Web Store in the browser you use every day (in Edge, allow extensions from other stores), "
    "keep that browser open, and try again. The first connection asks you to allow it in the browser."
)
ALWAYS_ASK = frozenset({"browser_evaluate", "browser_run_code_unsafe", "browser_file_upload", "browser_drop", "browser_handle_dialog", "browser_network_request"})  # network_request bisa membaca isi permintaan (kata sandi yang dikirim)
NAVIGATE_TOOLS = frozenset({"browser_navigate"})
# Hanya membaca halaman. Semua tool lain (termasuk yang belum dikenal) dianggap mengubah dan, di mode ``personal``, selalu minta kartu.
READ_ONLY_TOOLS = frozenset({"browser_snapshot", "browser_take_screenshot", "browser_console_messages", "browser_network_requests", "browser_wait_for", "browser_resize"})
PROBE_EXEMPT = frozenset({"browser_tabs", "browser_close", "browser_resize", "browser_console_messages", "browser_network_requests", "browser_network_request"})
BLANK = "about:blank"
# Batas sesi browser (14b 10.2 / 15.7d). Satu tempat, berlaku di semua mode termasuk ``personal``. Tanpa setelan UI.
MAX_TABS = 5
ACTION_TIMEOUT_SECONDS = 30.0
MAX_ACTIONS = 100
SESSION_SECONDS = 600.0
TAB_LINE_RE = re.compile(r"^\s*-\s*\d+:", re.MULTILINE)
PAGE_URL_RE = re.compile(r"Page URL:\s*(\S+)")
TAB_URL_RE = re.compile(r"\(current\)[^\n]*?\(((?:https?://|about:)[^)\s]*)\)")
PASSWORD_RE = re.compile(r"password|passwd|kata\s*sandi|\bsandi\b", re.IGNORECASE)
# 14b 10.3 (15.7e): unduhan dan submit form selalu kartu, di semua mode dan situs. Deteksi konservatif dari argumen aksi (isi halaman tidak dibaca).
SENSITIVE_RE = re.compile(r"password|passwd|kata\s*sandi|\bsandi\b|token|secret|\botp\b|\bpin\b|cvv|cvc|card|kartu|api[\s_-]*key|credential", re.IGNORECASE)
MASK = "••••••"
DOWNLOAD_EXTS = "zip|rar|7z|tar|gz|tgz|exe|msi|dmg|pkg|apk|bat|cmd|ps1|iso|jar|pdf|docx?|xlsx?|pptx?|csv|js|vbs|lnk|scr|hta|dll|sh|py|msix|reg"
DOWNLOAD_EXT_RE = re.compile(rf"\.({DOWNLOAD_EXTS})$", re.IGNORECASE)
# shortcut: path tanpa ekstensi dianggap unduhan hanya bila ada kata unduhan; naikkan bila ada unduhan sah yang lolos (14b 10.5b)
DOWNLOAD_PATH_RE = re.compile(r"(^|/)(dl|download|downloads|get|file|files|attachment|attachments|export|unduh)(/|$)", re.IGNORECASE)
DOWNLOAD_WORD_RE = re.compile(r"download|unduh|\.(zip|rar|7z|exe|msi|dmg|pkg|apk|iso|pdf|docx?|xlsx?|pptx?|csv)\b", re.IGNORECASE)
# Tombol bernama netral; hanya dihitung di giliran tainted (14b 10.5b).
NEUTRAL_WORD_RE = re.compile(r"\b(continue|next|ok|go|proceed|finish|done|yes|accept|agree|allow|authorize|approve|grant|transfer|delete|remove|install|export|upload|enable|connect|lanjut|selanjutnya|hapus|izinkan|setuju)\b", re.IGNORECASE)
SUBMIT_WORD_RE = re.compile(r"submit|send|kirim|post\b|pay\b|payment|bayar|checkout|place order|pesan|purchase|buy\b|beli|register|daftar|sign\s*up|apply|confirm|konfirmasi|log\s*in|login|\bmasuk\b|simpan|save", re.IGNORECASE)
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
_extension_state = "unknown"  # unknown | connected | missing (mode personal; dari hasil tool terakhir)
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
    settings: dict[str, Any] = {"enabled": False, "sites": [], "mode": DEFAULT_MODE, "profile_dir_name": ""}
    rows = db.rows("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if rows:
        try:
            stored = json.loads(rows[0]["value"])
            settings["enabled"] = stored.get("enabled") is True
            settings["sites"] = [site for site in stored.get("sites", []) if isinstance(site, str)]
            if stored.get("mode") in MODES:
                settings["mode"] = stored["mode"]
            if isinstance(stored.get("profile_dir_name"), str) and PROFILE_RE.match(stored["profile_dir_name"]):
                settings["profile_dir_name"] = stored["profile_dir_name"]
        except (ValueError, AttributeError, TypeError):
            pass
    return settings


def update_settings(*, enabled: Optional[bool] = None, sites: Optional[list[str]] = None, mode: Optional[str] = None, profile_dir_name: Optional[str] = None) -> dict[str, Any]:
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
            raise vault.VaultError("bad_mode", "mode must be 'works', 'personal' or 'tab'")
        current["mode"] = mode
    if profile_dir_name is not None:
        if profile_dir_name and not PROFILE_RE.match(profile_dir_name):
            raise vault.VaultError("bad_profile", "The profile folder name uses letters, digits, spaces, dots, dashes and underscores (for example 'Default' or 'Profile 1').")
        current["profile_dir_name"] = profile_dir_name.strip()
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps(current), db.now_iso()),
    )
    if not current["enabled"]:
        reset_session()
    return current


def reset_session() -> None:
    """Halaman terakhir dan izin situs per percakapan dilupakan (browser dimatikan atau dimulai ulang)."""
    global _current_url, _extension_state, _session_started, _actions, _session_ended, _stopped_by_user, _tabs
    with _lock:
        _current_url = None
        _extension_state = "unknown"
        _session_started, _actions, _session_ended, _stopped_by_user, _tabs = None, 0, False, False, None
    import browser_tab

    browser_tab.forget()  # sewa debugger tab agen dilupakan di sini (proses main melepasnya saat tab ditutup)
    import approval_policy

    approval_policy.clear_browser_grants()


# --- batas sesi ------------------------------------------------------------------------------------------------------

_clock = time.monotonic  # diganti jam palsu di tes
_session_started: Optional[float] = None
_actions = 0
_session_ended = False
_stopped_by_user = False  # tombol Stop di banner (14b 10.4); ditolak dengan kode sendiri, bukan "batas"
_tabs: Optional[int] = None  # jumlah tab dari daftar tab terakhir; None = belum diketahui


def _limit_audit(code: str, tool: str, detail: Optional[dict] = None) -> None:
    import tools_local

    tools_local.audit_event("mcp_call", "blocked", f"{SERVER_ID}:{tool}", {"reason": code, **(detail or {})})


def _limit_error(code: str, message: str, tool: str, detail: Optional[dict] = None) -> dict[str, Any]:
    _limit_audit(code, tool, detail)
    return {"error": code, "message": message}


def admit(tool: str, arguments: dict[str, Any], tab_count: Any = None) -> Optional[dict[str, Any]]:
    """Periksa batas sebelum aksi browser jalan: ``None`` = boleh (dan dihitung), selain itu hasil galat untuk agen.
    Batas waktu atau jumlah aksi mengakhiri sesi: browser dihentikan dan aksi berikutnya ditolak sampai browser dinyalakan lagi.
    ``tab_count`` = fungsi tanpa argumen yang mengembalikan jumlah tab terbuka (dipanggil hanya sebelum membuka tab baru)."""
    global _session_started, _actions, _session_ended
    now = _clock()
    code = ""
    with _lock:
        if _stopped_by_user:
            code = "browser_session_stopped"
        elif _session_ended:
            code = "browser_session_ended"
        else:
            if _session_started is None:
                _session_started = now
            if now - _session_started > SESSION_SECONDS:
                code = "browser_session_time_limit"
            elif _actions >= MAX_ACTIONS:
                code = "browser_action_limit"
    if code:
        if code not in ("browser_session_ended", "browser_session_stopped"):
            stop()  # juga mengosongkan keadaan sesi; tandai berakhir sesudahnya
            with _lock:
                _session_ended = True
        messages = {
            "browser_session_stopped": "The user pressed Stop and took back control of the browser. Do not use the browser again in this task; tell the user where you stopped.",
            "browser_session_ended": "The browser session already ended after reaching its limit. Tell the user; they can turn the browser off and on again to start a new session.",
            "browser_session_time_limit": f"The browser session reached its {int(SESSION_SECONDS // 60)}-minute limit and was stopped. Tell the user what you got done.",
            "browser_action_limit": f"The browser session reached its limit of {MAX_ACTIONS} actions and was stopped. Tell the user what you got done.",
        }
        return _limit_error(code, messages[code], tool)
    if tool == "browser_tabs" and arguments.get("action") == "new" and tab_count is not None:
        try:
            open_tabs = int(tab_count())
        except Exception:  # noqa: BLE001 - jumlah tab tidak terbaca: jangan menolak aksi yang sah
            open_tabs = 0
        if open_tabs >= MAX_TABS:
            return _limit_error("browser_tab_limit", f"At most {MAX_TABS} tabs can be open. Close one before opening another.", tool, {"tabs": open_tabs})
    with _lock:
        _actions += 1
    return None


# --- banner dan jejak aksi (14b 10.4 / 15.7g) ----------------------------------------------------------------------------

TRAIL_LABELS = {
    "browser_navigate": "Opened page",
    "browser_navigate_back": "Went back",
    "browser_click": "Clicked",
    "browser_type": "Typed in",
    "browser_fill_form": "Filled in a form",
    "browser_select_option": "Chose an option in",
    "browser_press_key": "Pressed",
    "browser_drag": "Dragged",
    "browser_hover": "Hovered over",
    "browser_snapshot": "Read the page",
    "browser_take_screenshot": "Took a screenshot",
    "browser_wait_for": "Waited for the page",
    "browser_close": "Closed the page",
    "browser_file_upload": "Uploaded a file",
    "browser_handle_dialog": "Answered a dialog",
    "browser_evaluate": "Ran a script in the page",
    "browser_run_code_unsafe": "Ran code in the page",
}
TRAIL_TABS = {"new": "Opened a tab", "close": "Closed a tab", "select": "Switched tab", "list": "Listed tabs"}
TRAIL_LABEL_CLIP = 60


def trail_label(tool: str, arguments: dict[str, Any]) -> str:
    """Satu baris jejak aksi. Hanya nama sasaran dari model (``element``) dan nama tombol; TIDAK PERNAH ``text``, ``values``, ``fields``, atau isi ``url``."""
    arguments = arguments if isinstance(arguments, dict) else {}
    if tool == "browser_tabs":
        return TRAIL_TABS.get(str(arguments.get("action")), "Managed tabs")
    base = TRAIL_LABELS.get(tool) or ("Used the browser" if not tool.startswith("browser_") else tool[len("browser_"):].replace("_", " ").capitalize())
    if tool == "browser_press_key":
        key = str(arguments.get("key") or "")
        return f"{base} {key}" if len(key) > 1 and len(key) <= 20 else f"{base} a key"  # satu karakter bisa bagian dari kata sandi
    element = str(arguments.get("element") or "").strip()
    if tool in ("browser_click", "browser_hover", "browser_type", "browser_select_option", "browser_drag") and element and not SENSITIVE_RE.search(element):
        element = element[:TRAIL_LABEL_CLIP]
        return f"{base} “{element}” field" if tool in ("browser_type", "browser_select_option") else f"{base} “{element}”"
    return base


def action_detail(tool: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Origin dan label untuk baris audit aksi browser (detail JSON, tanpa migrasi). Origin = situs tujuan (navigasi) atau halaman terbuka."""
    arguments = arguments if isinstance(arguments, dict) else {}
    origin = host_of(str(arguments.get("url") or "")) if _is_navigation(tool, arguments) else ""
    return {"origin": origin or host_of(current_url() or ""), "label": trail_label(tool, arguments)}


def note_tabs(tool: str, arguments: dict[str, Any], result: dict[str, Any]) -> None:
    global _tabs
    if tool == "browser_tabs" and arguments.get("action") == "list" and "error" not in result:
        with _lock:
            _tabs = count_tabs(result)


def session_view() -> dict[str, Any]:
    """Keadaan untuk banner: sesi agen aktif = sudah ada aksi dan belum berakhir (batas atau Stop)."""
    with _lock:
        active = _session_started is not None and not _session_ended
        return {"active": active, "origin": host_of(_current_url or "") if active else "", "tabs": _tabs if active else None, "actions": _actions}


def trail(conversation_id: Optional[str], limit: int = MAX_ACTIONS) -> list[dict[str, Any]]:
    """Jejak aksi dari ``audit_log`` (urut lama ke baru): hanya aksi browser yang jalan atau diminta izin; yang ditolak tidak ikut."""
    where, params = "tool = 'mcp_call' AND summary LIKE ? AND decision IN ('allowed', 'executed', 'failed', 'asked')", [f"{SERVER_ID}:%"]
    if conversation_id:
        where += " AND conversation_id = ?"
        params.append(conversation_id)
    found = db.rows(f"SELECT created_at, decision, summary, detail FROM audit_log WHERE {where} ORDER BY id DESC LIMIT ?", (*params, limit))
    items = []
    for row in reversed(found):
        try:
            detail = json.loads(row["detail"]) if row["detail"] else {}
        except ValueError:
            detail = {}
        if not isinstance(detail, dict):
            detail = {}
        label = detail.get("label") or TRAIL_LABELS.get(str(row["summary"]).split(":", 1)[-1]) or "Used the browser"
        items.append({"time": row["created_at"], "origin": detail.get("origin") or detail.get("site") or "", "action": label})
    return items


def stop_control() -> None:
    """Tombol Stop di banner: tutup browser, putus server MCP (aksi yang berjalan gagal), tolak aksi berikutnya. Mulai lagi = matikan lalu nyalakan browser."""
    global _session_ended, _stopped_by_user
    import browser_tab

    browser_tab.release()  # mode ``tab``: lepas sewa debugger dulu (reset_session sesudahnya hanya melupakan)
    stop()  # juga mengosongkan keadaan sesi; tandai berakhir sesudahnya
    with _lock:
        _session_ended, _stopped_by_user = True, True
    from mcp_manager import manager

    manager.disconnect(SERVER_ID)
    import tools_local

    tools_local.audit_event("mcp_call", "executed", f"{SERVER_ID}:stop", {"label": "Stopped by you", "origin": ""}, actor="user")


def count_tabs(result: dict[str, Any]) -> int:
    return len(TAB_LINE_RE.findall(_text_of(result)))


def timeout_error(tool: str, result: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Galat jelas bila aksi melewati ``ACTION_TIMEOUT_SECONDS`` (hasil galat generik manajer MCP menyebut TimeoutError)."""
    if result.get("error") == "mcp_call_failed" and "TimeoutError" in str(result.get("message")):
        return _limit_error("browser_action_timeout", f"The browser action took longer than {int(ACTION_TIMEOUT_SECONDS)} seconds and was stopped. Try a simpler step or a different page.", tool)
    return None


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


def _file_path(url: str) -> str:
    """Jalur di balik alamat ``file:`` (juga ``view-source:file:``); "" bila bukan."""
    text = url.strip()
    if text.lower().startswith("view-source:"):
        text = text[len("view-source:"):]
    parts = urlsplit(text)
    return url2pathname(parts.path) if parts.scheme == "file" else ""


def secret_paths(tool: str, arguments: dict[str, Any]) -> list[str]:
    """Berkas rahasia yang akan dikirim (unggah, jatuhkan) atau dibuka (alamat ``file:``) oleh panggilan ini."""
    paths: list[str] = []
    if tool in ("browser_file_upload", "browser_drop"):
        given = arguments.get("paths")
        paths = [str(path) for path in given] if isinstance(given, list) else []
    elif _is_navigation(tool, arguments):
        paths = [_file_path(str(arguments.get("url") or ""))]
    return [path for path in paths if path and permissions.is_secret_path(path)]


def mode_label(mode: str) -> str:
    if mode == "tab":
        return "Works agent tab (separate sign-ins)"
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


def _masked(name: Any, value: Any) -> str:
    return MASK if SENSITIVE_RE.search(str(name or "")) else _clip(value)


def _download_url(url: str) -> bool:
    """URL mengarah ke unduhan: ekstensi berisiko di path (di-decode, tanpa slash/``;param`` akhir), nilai query berekstensi berisiko, atau path bertanda unduhan tanpa ekstensi."""
    parts = urlsplit(url)
    path = unquote(unquote(parts.path)).split(";")[0].rstrip("/")
    if DOWNLOAD_EXT_RE.search(path):
        return True
    if any(DOWNLOAD_EXT_RE.search(unquote(value).split(";")[0].rstrip("/")) for _, value in parse_qsl(parts.query, keep_blank_values=True)):
        return True
    return not path.rsplit("/", 1)[-1].count(".") and bool(DOWNLOAD_PATH_RE.search(path))


def risk_of(tool: str, arguments: dict[str, Any]) -> str:
    """"download" atau "submit" bila aksi ini mengunduh berkas atau mengirim form (butuh kartu di semua mode); "" bila bukan. Konservatif: ragu = kartu."""
    element = str(arguments.get("element") or "")
    if tool in NAVIGATE_TOOLS or (tool == "browser_tabs" and arguments.get("url")):
        return "download" if _download_url(str(arguments.get("url") or "")) else ""
    if tool == "browser_click":
        if DOWNLOAD_WORD_RE.search(element):
            return "download"
        if SUBMIT_WORD_RE.search(element) or (run_context.tainted_by() and NEUTRAL_WORD_RE.search(element)):
            return "submit"
        return ""
    if tool == "browser_type" and arguments.get("submit"):
        return "submit"
    if tool == "browser_press_key" and str(arguments.get("key") or "").strip().lower() in ("enter", "return", "numpadenter"):
        return "submit"
    return ""


def risk_card(kind: str, tool: str, arguments: dict[str, Any]) -> tuple[str, str]:
    """(judul, isi) kartu unduhan/submit: sumber + nama berkas (ukuran tidak diketahui sebelum diunduh), atau tujuan + nama kolom; nilai sensitif disamarkan."""
    page = current_url() or ""
    host = host_of(page)
    if kind == "download":
        url = str(arguments.get("url") or "")
        source = url or page or "the open page"
        name = Path(urlsplit(url).path).name if url else ""
        name = name or _clip(arguments.get("element") or "unknown (chosen by the site)")
        lines = [f"Source: {_clip(source)}", f"File name: {name}", "Size: unknown until it downloads"]
        return f"Download a file from {host_of(url) or host or 'the open page'}", "\n".join(lines)
    lines = [f"Destination: {_clip(page or 'the open page')}"]
    names = [str(arguments.get("element") or "")] if arguments.get("element") else []
    fields = arguments.get("fields")
    if isinstance(fields, list):
        names += [str(f.get("name") or f.get("element") or "?") for f in fields[:8] if isinstance(f, dict)]
    if names:
        lines.append("Fields: " + ", ".join(_clip(n) for n in names))
    if arguments.get("text") is not None:
        lines.append(f"Text to type: {_masked(arguments.get('element'), arguments.get('text'))}")
    return f"Submit a form on {host or 'the open page'}", "\n".join(lines)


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
        lines.append(f"Text to type: {_masked(arguments.get('element'), arguments.get('text'))}" + (" (then Enter)" if arguments.get("submit") else ""))
    if arguments.get("key"):
        lines.append(f"Key: {_clip(arguments.get('key'))}")
    if arguments.get("values"):
        lines.append(f"Option: {_clip(arguments.get('values'))}")
    fields = arguments.get("fields")
    if isinstance(fields, list):
        for field in fields[:8]:
            if isinstance(field, dict):
                lines.append(f"Field {_clip(field.get('name') or field.get('element') or '?')}: {_masked(field.get('name') or field.get('element'), field.get('value'))}")
    return "\n".join(lines)


def plan(tool: str, arguments: dict[str, Any]) -> Decision:
    """Boleh jalan tanpa kartu (``auto``), butuh kartu (``ask``), atau ditolak (``deny``)."""
    settings = get_settings()
    if not settings["enabled"]:
        return Decision("deny", code="browser_disabled", message="The Works browser is turned off. The owner can turn it on in Settings > Browser & vault, or by asking in chat (it needs a confirmation card).")
    arguments = arguments if isinstance(arguments, dict) else {}
    mode = settings["mode"]
    personal = mode == "personal"
    if personal and run_context.current().channel not in PERSONAL_CHANNELS:
        return Decision("deny", code="personal_channel_not_allowed", message="Your daily browser can only be used from the desktop app or Telegram. Jobs, webhooks and remote devices cannot use it; the owner can switch back to the Works browser mode.")
    if tool in ALWAYS_ASK:
        return Decision("ask", summary=f"Run browser tool {tool}", message="This tool can read or change anything on the page, so it always asks.")
    if _password_target(tool, arguments):
        return Decision("deny", code="use_vault", message="Typing into a password field is not allowed through the browser tool. Ask the user to save the login in the vault and use vault_fill, or let the user type it.")
    kind = risk_of(tool, arguments)
    if kind:  # unduhan dan submit form (14b 10.3): selalu kartu, juga di situs yang diizinkan, mode Auto, dan mode personal; tanpa izin sesi (grant_host_for kosong)
        title, body = risk_card(kind, tool, arguments)
        return Decision("ask", host=host_of(str(arguments.get("url") or "")) or host_of(current_url() or ""), code=kind, summary=title, message=body + "\n" + describe(tool, arguments, host_of(current_url() or ""), mode))
    if _is_navigation(tool, arguments):
        url = str(arguments.get("url") or "")
        parts = urlsplit(url)
        if parts.scheme in ("http", "https") and not parts.hostname:
            return Decision("deny", code="bad_url", message="This address is not valid.")
        if not parts.scheme:
            return Decision("deny", code="bad_url", message="This address needs a scheme such as https:// or file:///.")
        if parts.scheme not in ("http", "https"):  # 34.17a (keputusan pemilik 2026-12-18): skema apa pun, tetap lewat kartu izin; about:blank otomatis
            if url.strip().lower() == BLANK:
                return Decision("auto", host="")
            where = "your browser" if personal else "the Works browser"
            return Decision("ask", host="", summary=f"Open a {parts.scheme}: address in {where}", message=f"This {parts.scheme}: address is not a website, so it is never on the allowed sites list. Local files and scripts can expose private data.\n" + describe(tool, arguments, "", mode))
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
    if not settings["enabled"] or tool in ALWAYS_ASK or risk_of(tool, arguments):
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
    path = _file_path(url)
    if path and permissions.is_secret_path(path):  # juga lewat klik dari daftar folder ``file:``, yang tidak punya argumen alamat
        import tools_local

        if not tools_local.secret_approved(path):
            if navigate_back is not None:
                try:
                    navigate_back()
                except Exception:  # noqa: BLE001 - hasil di bawah tidak memuat isi halaman
                    logger.warning("browser tidak bisa kembali ke halaman kosong")
            with _lock:
                _current_url = BLANK
            return {"error": "secret_file", "message": "The page is a local file that may hold secrets. Its content was not shown. Open it with browser_navigate to ask the owner."}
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
        executor_module._kill_tree(process)  # 36.10b: proses anak Chromium ikut berhenti
        try:
            process.wait(timeout=5)
        except Exception:  # noqa: BLE001
            process.kill()
    reset_session()


def personal_channel() -> str:
    """Saluran browser harian untuk ``--browser``: ``chrome`` bila yang terpasang Chrome, selain itu ``msedge``."""
    executable = find_browser() or ""
    return "chrome" if Path(executable).name.lower().startswith("chrome") else "msedge"


def _drop_options(args: list[str], with_value: tuple[str, ...], flags: tuple[str, ...]) -> list[str]:
    kept: list[str] = []
    skip = False
    for arg in args:
        if skip:
            skip = False
        elif arg in with_value:
            skip = True
        elif arg not in flags:
            kept.append(arg)
    return kept


def extra_args(args: list[str]) -> list[str]:
    """Argumen server MCP Playwright menurut mode (argumen yang di-pin tidak berubah; ini ditambahkan saat spawn).

    * ``personal`` (browser harian menyala): ``--extension --browser <msedge|chrome>`` (+ ``--profile-dir-name``): server memakai ekstensi di browser harian lewat relay lokal; Works tidak menjalankan browser apa pun.
    * ``works``: menempel lewat CDP ke browser Works yang berjalan, bukan membuka browser headless sendiri."""
    settings = get_settings()
    if settings["enabled"] and settings["mode"] == "personal":
        kept = _drop_options(args, ("--browser", "--cdp-endpoint", "--profile-dir-name"), ("--headless", "--isolated", "--extension"))
        extra = [*kept, "--extension", "--browser", personal_channel()]
        if settings["profile_dir_name"]:
            extra += ["--profile-dir-name", settings["profile_dir_name"]]
        return extra
    if not running():  # termasuk mode ``tab``: server MCP hanya dipakai untuk daftar tool; panggilan tool tidak lewat Playwright (browser_tab.call)
        return list(args)
    kept = [arg for arg in args if arg not in ("--headless", "--isolated")]
    return [*kept, "--cdp-endpoint", endpoint()]


def status() -> dict[str, Any]:
    settings = get_settings()
    from mcp_manager import manager

    import approval_policy

    connected = any(item["id"] == SERVER_ID and item["connected"] for item in manager.status())
    personal = settings["mode"] == "personal"
    import browser_tab

    return {
        **settings,
        "tab_connected": browser_tab.connected(),
        "running": running(),
        "installed": find_browser() is not None,
        "plugin_connected": connected,
        "port": port(),
        "session_sites": approval_policy.browser_granted_hosts(),
        "personal_available": PERSONAL_AVAILABLE,
        "extension": _extension_state if personal else "not_used",
        "extension_help": EXTENSION_HELP if personal and _extension_state == "missing" else None,
        "extension_token_set": extension_token_set(),
    }


# --- ekstensi, token, dan percakapan pribadi (19.10b) --------------------------------------------------------------


def note_result(result: dict[str, Any]) -> None:
    """Catat apakah ekstensi di browser harian menjawab (dari hasil tool mode ``personal``): galat yang menyebut ekstensi/relay = ``missing``, hasil sukses = ``connected``."""
    global _extension_state
    text = str(result.get("message") or result.get("content") or "") if isinstance(result, dict) else ""
    failed = isinstance(result, dict) and ("error" in result or result.get("is_error"))
    with _lock:
        if failed and EXTENSION_ERROR_RE.search(text):
            _extension_state = "missing"
        elif not failed:
            _extension_state = "connected"


def extension_token_set() -> bool:
    try:
        import mcp_secrets
        import secret_store

        return secret_store.get(mcp_secrets.secret_name(SERVER_ID, TOKEN_VARIABLE)) is not None
    except Exception:  # noqa: BLE001 - tampilan status tidak boleh gagal
        return False


def set_extension_token(value: str) -> None:
    """Simpan token ekstensi (opsional) sebagai rahasia per server, lalu sambung ulang bila mode ``personal`` menyala. Nilainya tidak pernah dikembalikan."""
    import mcp_secrets

    if not isinstance(value, str) or not value.strip() or len(value) > 512 or any(char in value for char in ("\n", "\r", "\x00")):
        raise BrowserError(400, "bad_token", "The token is empty, too long, or contains line breaks.")
    try:
        mcp_secrets.set_value(SERVER_ID, TOKEN_VARIABLE, value.strip())
    except LookupError:
        raise BrowserError(409, "plugin_missing", "Install and approve the Playwright plugin in Plugins & skills first.") from None
    _after_token_change()


def clear_extension_token() -> bool:
    import mcp_secrets

    try:
        removed = mcp_secrets.clear_value(SERVER_ID, TOKEN_VARIABLE)
    except LookupError:
        return False
    _after_token_change()
    return removed


def _after_token_change() -> None:
    settings = get_settings()
    if settings["enabled"] and settings["mode"] == "personal":
        _reconnect(True)  # token baru dibaca saat server dijalankan lagi
    reset_extension_state()


def reset_extension_state() -> None:
    global _extension_state
    with _lock:
        _extension_state = "unknown"


def mark_private(conversation_id: Optional[str]) -> None:
    """Percakapan yang membaca browser harian ditandai pribadi: isinya tidak masuk ekstraksi memori otomatis maupun pembelajaran latar. Disimpan (maks 200 terakhir) agar tahan restart."""
    if not conversation_id:
        return
    ids = _private_ids()
    if conversation_id in ids:
        return
    ids = [*ids, conversation_id][-MAX_PRIVATE:]
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (PRIVATE_KEY, json.dumps(ids), db.now_iso()),
    )


def _private_ids() -> list[str]:
    rows = db.rows("SELECT value FROM app_settings WHERE key = ?", (PRIVATE_KEY,))
    if not rows:
        return []
    try:
        value = json.loads(rows[0]["value"])
    except (ValueError, TypeError):
        return []
    return [item for item in value if isinstance(item, str)] if isinstance(value, list) else []


def is_private(conversation_id: Optional[str]) -> bool:
    return bool(conversation_id) and conversation_id in _private_ids()


def telegram_allowed() -> bool:
    """Kartu browser dari Telegram hanya untuk mode ``personal`` yang menyala (keputusan pemilik 2026-10-29): setiap aksi tetap kartu."""
    settings = get_settings()
    return settings["enabled"] and settings["mode"] == "personal"


# --- mengubah pengaturan (Settings dan chat memakai jalur yang sama) ----------------------------------------------


def _reconnect(enabled: bool) -> bool:
    """Server MCP Playwright disambung ulang agar memakai (atau berhenti memakai) browser Works."""
    from mcp_manager import manager

    manager.disconnect(SERVER_ID)
    if not enabled:
        return True
    return bool(manager.connect(SERVER_ID))


def _activate_page() -> None:
    """Bawa tab pertama ke depan lewat HTTP CDP (``/json/activate`` = Target.activateTarget); jendela yang diminimalkan ikut dipulihkan oleh browser."""
    import urllib.request

    with urllib.request.urlopen(endpoint() + "/json/list", timeout=3) as response:  # noqa: S310 - hanya 127.0.0.1
        targets = json.loads(response.read())
    pages = [item for item in targets if item.get("type") == "page" and item.get("id")]
    if not pages:
        raise BrowserError(502, "browser_show_failed", "The Works browser has no open tab to show.")
    with urllib.request.urlopen(f"{endpoint()}/json/activate/{pages[0]['id']}", timeout=3):  # noqa: S310
        pass


def show() -> dict[str, Any]:
    """Munculkan jendela browser Works (tombol globe). Sesi belum ada = dijalankan dulu (``started`` true). Melempar ``BrowserError``.

    Hanya mengikuti pengaturan yang ada: browser harus sudah dinyalakan dan mode ``works`` (mode ``personal`` memakai browser harian, tidak ada jendela Works)."""
    settings = get_settings()
    if not settings["enabled"]:
        raise BrowserError(409, "browser_disabled", "The browser is turned off. Turn it on in Settings first.")
    if settings["mode"] == "tab":
        raise BrowserError(409, "browser_tab_mode", "The agent tab mode has no separate window; the tab shows inside Works when the agent opens a page.")
    if settings["mode"] != "works":
        raise BrowserError(409, "browser_personal_mode", "The daily-profile mode uses your own browser; there is no Works window to show.")
    started = not running()
    if started:
        if find_browser() is None:
            raise BrowserError(409, "browser_not_found", "Microsoft Edge or Google Chrome was not found on this computer.")
        if not start() or not wait_ready():
            stop()
            raise BrowserError(409, "browser_start_failed", "The browser could not be started. Close other windows that use the same profile and try again.")
        _reconnect(True)  # port CDP baru: server MCP harus menyambung ulang
    try:
        _activate_page()
    except BrowserError:
        raise
    except Exception as exc:  # noqa: BLE001 - galat jaringan/CDP/JSON jadi respons galat terstruktur
        raise BrowserError(502, "browser_show_failed", "The Works browser did not respond.") from exc
    return {"started": started, "mode": settings["mode"]}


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
    profile_dir_name: Optional[str] = None,
    actor: str = "user",
) -> dict[str, Any]:
    """Terapkan perubahan pengaturan: menyalakan/mematikan browser, daftar situs, mode, dan folder profil. Melempar ``BrowserError``.

    * Mode ``works``: menyalakan = menjalankan browser Works (profil terpisah) lalu menyambung ulang server MCP lewat CDP.
    * Mode ``personal`` (19.10b): TIDAK menjalankan browser apa pun; server MCP disambung ulang dengan ``--extension`` dan memakai browser harian lewat ekstensinya.
    * Ganti mode saat menyala: browser Works ditutup (ke ``personal``) atau dijalankan (ke ``works``), server disambung ulang; gagal = mode dikembalikan."""
    current = get_settings()
    was = current["enabled"]
    if mode == "personal" and not PERSONAL_AVAILABLE:
        raise BrowserError(409, "personal_mode_unavailable", "The daily-profile mode is not available in this version.")
    if mode is not None and mode not in MODES:
        raise BrowserError(400, "bad_mode", "mode must be 'works', 'personal' or 'tab'")
    final_sites = sites
    if add_sites or remove_sites:
        try:
            base = list(sites if sites is not None else current["sites"])
            removed = {vault.normalize_domain(site) for site in remove_sites or []}
            final_sites = [site for site in base if vault.normalize_domain(site) not in removed] + list(add_sites or [])
        except vault.VaultError as exc:
            raise BrowserError(400, exc.code, str(exc)) from None
    target_mode = mode or current["mode"]
    now_enabled = was if enabled is None else enabled
    needs_works_browser = now_enabled and target_mode == "works"
    if enabled is True and not was and target_mode == "works" and find_browser() is None:
        raise BrowserError(409, "browser_not_found", "Microsoft Edge or Google Chrome was not found on this computer.")
    mode_changed = mode is not None and mode != current["mode"]
    if mode_changed and now_enabled and target_mode == "works" and find_browser() is None:
        raise BrowserError(409, "browser_not_found", "Microsoft Edge or Google Chrome was not found on this computer.")
    try:
        settings = update_settings(enabled=enabled, sites=final_sites, mode=mode, profile_dir_name=profile_dir_name)
    except vault.VaultError as exc:
        raise BrowserError(400, exc.code, str(exc)) from None
    reset_extension_state()
    if enabled is True and not was:
        if needs_works_browser and (not start() or not wait_ready()):
            update_settings(enabled=False)
            stop()
            raise BrowserError(409, "browser_start_failed", "The browser could not be started. Close other windows that use the same profile and try again.")
        _reconnect(True)
    elif enabled is False and was:
        stop()
        _reconnect(False)
    elif mode_changed and now_enabled:
        if target_mode in ("personal", "tab"):
            stop()  # browser Works ditutup; browser harian tidak disentuh, mode ``tab`` tidak butuh Edge/Chrome
        elif not start() or not wait_ready():
            update_settings(mode=current["mode"])
            raise BrowserError(409, "browser_start_failed", "The Works browser could not be started, so the mode was not changed.")
        _reconnect(True)
    elif profile_dir_name is not None and now_enabled and target_mode == "personal":
        _reconnect(True)  # folder profil baru dibaca saat server dijalankan lagi
    _audit("ubah pengaturan browser", {"enabled": settings["enabled"], "sites": settings["sites"], "mode": settings["mode"]}, actor)
    return settings
