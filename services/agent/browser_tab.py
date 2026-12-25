"""Mode ``tab`` (34.9c): tab agen di dalam Works, dikendalikan lewat API loopback bertoken proses main (34.9b).

Alamat + token API tab agen diterima sekali dari proses main (``set_connection``, lewat POST berotentikasi ke backend) dan HANYA disimpan di memori. Tidak pernah
dikembalikan oleh endpoint apa pun, dicatat di log/audit, ditulis ke berkas, atau diteruskan ke renderer/PTY. Host selalu ``127.0.0.1``.

Tool tetap bernama ``browser_*`` (deklarasi dari server MCP Playwright), tetapi panggilannya dipetakan ke metode API desktop. Izin, kartu, batas aksi, penolakan kolom sandi,
dan pagar hasil memakai kode yang sama dengan mode ``works`` (``browser_control.plan`` / ``admit`` / ``after``); modul ini hanya mengeksekusi.
"""

from __future__ import annotations

import json
import re
import threading
import urllib.request
from typing import Any, Optional

HOST = "127.0.0.1"  # tidak pernah diterima dari payload
RPC_TIMEOUT_SECONDS = 30.0
TOKEN_RE = re.compile(r"^[0-9a-f]{48}$")
REF_RE = re.compile(r"^@?e\d{1,6}$")
PAUSED_ERROR = "dijeda pemilik"  # galat API desktop saat pemilik mengklik/mengetik di tab (34.9d)
PAUSED_MESSAGE = "The owner took over this tab by clicking or typing in it, so control is paused. Do not retry and do not look for another way to act on this tab. Tell the owner you are paused and wait for them to press Continue."
RETRY_ERRORS = ("sewa tidak valid", "tab tidak ditemukan")

_lock = threading.RLock()
_port: Optional[int] = None
_token: Optional[str] = None
_tab_id: Optional[str] = None
_lease_id: Optional[str] = None


class TabError(Exception):
    """Galat API desktop; pesannya sudah disaring proses main (tanpa isi halaman)."""


def valid_connection(port: Any, token: Any) -> bool:
    return isinstance(port, int) and not isinstance(port, bool) and 1 <= port <= 65535 and isinstance(token, str) and bool(TOKEN_RE.match(token))


def set_connection(port: int, token: str) -> None:
    """Simpan alamat+token baru (proses main memanggil ini setelah tiap (re)start backend). Sewa lama ikut dilupakan."""
    global _port, _token
    if not valid_connection(port, token):
        raise ValueError("invalid connection")
    with _lock:
        _port, _token = port, token
    forget()


def clear() -> None:
    global _port, _token
    with _lock:
        _port, _token = None, None
    forget()


def connected() -> bool:
    with _lock:
        return _port is not None and _token is not None


def forget() -> None:
    """Lupakan tab+sewa di sisi backend (tidak menghubungi desktop)."""
    global _tab_id, _lease_id
    with _lock:
        _tab_id, _lease_id = None, None


def rpc(method: str, params: Optional[dict[str, Any]] = None, timeout: float = RPC_TIMEOUT_SECONDS) -> dict[str, Any]:
    with _lock:
        port, token = _port, _token
    if port is None or token is None:
        raise TabError("The Works agent tab is not connected. Restart Works.")
    body = json.dumps({"method": method, "params": params or {}}).encode("utf-8")
    request = urllib.request.Request(
        f"http://{HOST}:{port}/rpc",
        data=body,
        method="POST",
        headers={"Content-Type": "application/json", "X-Works-Token": token},
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # loopback tidak boleh lewat proksi
    try:
        with opener.open(request, timeout=timeout) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except Exception as exc:  # noqa: BLE001 - jangan memuat alamat/token dari pesan galat
        raise TabError("The Works agent tab did not respond.") from None
    if not isinstance(payload, dict):
        raise TabError("The Works agent tab returned an invalid answer.")
    if "error" in payload:
        raise TabError(str(payload["error"])[:200])
    result = payload.get("result")
    return result if isinstance(result, dict) else {}


def _acquire() -> str:
    global _tab_id, _lease_id
    with _lock:
        tab_id = _tab_id
    if tab_id is None:
        raise TabError("No page is open. Use browser_navigate first.")
    leased = rpc("lease.acquire", {"tabId": tab_id})
    with _lock:
        _lease_id = str(leased["leaseId"])
        return _lease_id


def _open(url: str) -> None:
    global _tab_id, _lease_id
    opened = rpc("tab.open", {"url": url})  # URL diperiksa lagi di sisi desktop (parseBrowserUrl + port Works/API diblok)
    with _lock:
        _tab_id, _lease_id = str(opened["tabId"]), None
    _acquire()


def _with_lease(action: Any) -> dict[str, Any]:
    """Jalankan ``action(leaseId)``; sewa/tab yang hilang (mis. backend restart, tab ditutup) dicoba sekali lagi dengan sewa baru."""
    with _lock:
        lease = _lease_id
        have_tab = _tab_id is not None
    if not have_tab:
        raise TabError("No page is open. Use browser_navigate first.")
    try:
        return action(lease or _acquire())
    except TabError as exc:
        if str(exc) not in RETRY_ERRORS:
            raise
    return action(_acquire())


def _page(url: str, body: str = "", title: str = "") -> dict[str, Any]:
    header = f"Page URL: {url}\n" + (f"Page Title: {title}\n" if title else "")
    return {"is_error": False, "content": header + body}


def _ref(arguments: dict[str, Any]) -> str:
    ref = str(arguments.get("ref") or arguments.get("target") or "").strip()  # Playwright MCP baru menamai argumen ini `target`
    if not REF_RE.match(ref):
        raise TabError("ref must come from the latest browser_snapshot, for example @e3.")
    return ref if ref.startswith("@") else f"@{ref}"


def current_url() -> Optional[str]:
    """Alamat tab agen sekarang (probe untuk ``browser_control.after``)."""
    try:
        return str(_with_lease(lambda lease: rpc("url", {"leaseId": lease})).get("url") or "") or None
    except TabError:
        return None


def blank() -> None:
    """Halaman di situs yang tidak diizinkan: kembali ke ``about:blank`` (isinya tidak pernah sampai ke agen)."""
    _with_lease(lambda lease: rpc("blank", {"leaseId": lease}))


def release() -> None:
    """Lepas sewa debugger (tombol Stop / sesi berakhir). Galat diabaikan: sewa hangus sendiri bila tidak dipakai."""
    with _lock:
        lease = _lease_id
    forget()
    if lease and connected():
        try:
            rpc("lease.release", {"leaseId": lease})
        except TabError:
            pass


def unsupported(tool: str) -> dict[str, Any]:
    return {"error": "tab_tool_unsupported", "message": f"{tool} is not available in the agent tab mode. Use browser_navigate, browser_snapshot, browser_click, browser_type or browser_take_screenshot."}


def call(tool: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Peta tool ``browser_*`` ke API desktop. Hasil berbentuk sama dengan hasil MCP (``content`` diawali ``Page URL:``), atau ``{"error": ..., "message": ...}``."""
    try:
        return _call(tool, arguments)
    except TabError as exc:
        if str(exc) == PAUSED_ERROR:
            return {"error": "tab_paused_by_owner", "message": PAUSED_MESSAGE}  # hasil tool yang jelas, bukan crash; matriks izin tidak berubah
        return {"error": "tab_call_failed", "message": str(exc)}


def _call(tool: str, arguments: dict[str, Any]) -> dict[str, Any]:
    if tool == "browser_navigate":
        url = str(arguments.get("url") or "")
        with _lock:
            has_tab = _tab_id is not None
        if not has_tab:
            _open(url)
        else:
            try:
                _with_lease(lambda lease: rpc("navigate", {"leaseId": lease, "url": url}))
            except TabError as exc:
                if str(exc) != "tab tidak ditemukan":
                    raise
                _open(url)
        return _snapshot_result()
    if tool == "browser_snapshot":
        return _snapshot_result()
    if tool == "browser_navigate_back":
        _with_lease(lambda lease: rpc("back", {"leaseId": lease}))
        return _snapshot_result()
    if tool == "browser_click":
        ref = _ref(arguments)
        _with_lease(lambda lease: rpc("click", {"leaseId": lease, "ref": ref}))
        return _after_action("Clicked.")
    if tool == "browser_type":
        ref = _ref(arguments)
        if arguments.get("submit"):
            raise TabError("submit is not available in the agent tab mode. Click the submit button; that asks the owner.")
        text = arguments.get("text")
        _with_lease(lambda lease: rpc("type", {"leaseId": lease, "ref": ref, "text": text}))
        return _after_action("Typed.")
    if tool == "browser_take_screenshot":
        shot = _with_lease(lambda lease: rpc("screenshot", {"leaseId": lease}))
        data_url = str(shot.get("dataUrl") or "")
        prefix = "data:image/png;base64,"
        if not data_url.startswith(prefix):
            raise TabError("The screenshot failed.")
        result = _page(str(shot.get("url") or ""), "Screenshot of the page is attached.")
        result["__images__"] = [{"type": "inline", "mime_type": "image/png", "data": data_url[len(prefix):]}]
        return result
    if tool == "browser_tabs":
        if arguments.get("action") != "list":
            return unsupported(tool)
        info = _with_lease(lambda lease: rpc("url", {"leaseId": lease})) if _tab_id else {}
        line = f"- 0: (current) [{info.get('title', '')}]({info['url']})" if info.get("url") else "No tabs open."
        return {"is_error": False, "content": line}
    if tool == "browser_close":
        with _lock:
            tab_id = _tab_id
        if tab_id:
            release()
            try:
                rpc("tab.close", {"tabId": tab_id})
            except TabError:
                pass
        return {"is_error": False, "content": "Closed."}
    return unsupported(tool)


def _snapshot_result() -> dict[str, Any]:
    snap = _with_lease(lambda lease: rpc("snapshot", {"leaseId": lease}))
    return _page(str(snap.get("url") or ""), str(snap.get("snapshot") or ""), str(snap.get("title") or ""))


def _after_action(message: str) -> dict[str, Any]:
    info = _with_lease(lambda lease: rpc("url", {"leaseId": lease}))  # menunggu pengalihan selesai; hasil memuat alamat akhir untuk pagar situs
    return _page(str(info.get("url") or ""), message)
