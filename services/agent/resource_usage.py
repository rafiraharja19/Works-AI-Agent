"""36.10a: menempelkan proses Windows ke Works dan menyusun angka untuk tampilan "Works" dan "This PC".

Dibaca hanya saat diminta (tanpa thread atau perulangan latar). Hasilnya tidak disimpan dan tidak dicatat di log; satu-satunya yang
diingat di memori adalah waktu CPU pembacaan terakhir. Baris membawa id buram, bukan PID. Tidak ada proses yang dihentikan di sini."""

from __future__ import annotations

import hashlib
import os
import secrets
import threading
import time
from typing import Any, NamedTuple, Optional

import browser_control
import browser_tab
import process_manager
import process_table
from store import bot_teams, chat_data

_MIN_GAP_SECONDS = 1.0  # pembacaan lebih rapat dari ini tidak menggantikan acuan CPU
_MAX_GAP_SECONDS = 10.0  # acuan lebih tua dari ini (panel sempat ditutup) tidak dipakai
_REUSE_SLACK_SECONDS = 2.0
MACHINE = 0  # kunci total seluruh PC di hasil CpuSampler; PID 0 (Idle) tidak pernah ada di daftar proses
_DESKTOP_TIMEOUT_SECONDS = 2.0
_MODEL_APPS = {"ollama.exe": "Ollama", "ollama app.exe": "Ollama", "lm studio.exe": "LM Studio", "lms.exe": "LM Studio"}
_WINDOWS_NAMES = {"svchost": "Windows services", "msmpeng": "Antimalware Service Executable", "dwm": "Desktop Window Manager",
                  "searchindexer": "Windows Search"}
_SHELL_APPS = {"explorer", "dwm", "csrss", "winlogon", "sihost", "fontdrvhost", "taskhostw"}  # sesi pengguna, tetapi bagian Windows
_STOPPABLE_KINDS = {"tab", "terminal", "process", "session", "browser"}  # RM-3: hanya yang dimulai Works
_ID_SALT = secrets.token_bytes(16)


class Root(NamedTuple):
    """Satu proses milik Works; keturunannya ikut ke baris ``(group, key)``. ``before`` = waktu mulai paling akhir yang masih masuk akal;
    proses yang lebih muda memakai PID yang sudah dipakai ulang. ``None`` hanya bila pemanggil masih memegang handle prosesnya."""

    pid: int
    group: str  # works | agents | terms | browser | models
    key: str  # "jenis" atau "jenis:ident"
    name: str
    before: Optional[float] = None
    conversation_id: Optional[str] = None
    target: Optional[str] = None
    busy: bool = False  # sedang bekerja: Stop butuh konfirmasi


def attribute(procs: list[process_table.Proc], roots: list[Root]) -> dict[int, Root]:
    """PID -> root leluhur terdekat. Tautan induk hanya sah bila induk lebih tua dari anaknya (PID induk mati bisa dipakai ulang)."""
    table = {row.pid: row for row in procs}
    marks: dict[int, Root] = {}
    for root in roots:
        row = table.get(root.pid)
        if row is not None and (root.before is None or row.created <= root.before):
            marks.setdefault(root.pid, root)
    claims: dict[int, Root] = {}
    for row in procs:
        node: Optional[process_table.Proc] = row
        seen: set[int] = set()
        while node is not None and node.pid not in seen:
            if node.pid in marks:
                claims[row.pid] = marks[node.pid]
                break
            seen.add(node.pid)
            parent = table.get(node.ppid)
            node = parent if parent is not None and parent.created <= node.created else None
    return claims


class CpuSampler:
    """CPU dari selisih dua pembacaan terhadap seluruh inti. Kunci ``(pid, waktu mulai)`` supaya PID yang dipakai ulang tidak mewarisi angka."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._cpu: dict[tuple[int, float], float] = {}
        self._at: Optional[float] = None
        self._system: Optional[tuple[float, float]] = None

    def percent(self, procs: list[process_table.Proc], now: float, cores: int,
                system: Optional[tuple[float, float]] = None) -> Optional[dict[int, float]]:
        current = {(row.pid, row.created): row.cpu for row in procs}
        with self._lock:
            previous, then, before = self._cpu, self._at, self._system
            gap = None if then is None else now - then
            if gap is None or gap >= _MIN_GAP_SECONDS:
                self._cpu, self._at, self._system = current, now, system
        if gap is None or not 0 < gap <= _MAX_GAP_SECONDS:
            return None
        # Proses yang tidak ada di acuan lahir sesudahnya, jadi seluruh waktu CPU-nya jatuh di selang ini.
        result = {row.pid: max(0.0, row.cpu - previous.get((row.pid, row.created), 0.0)) / (gap * cores) * 100 for row in procs}
        if system is not None and before is not None and system[1] > before[1]:
            result[MACHINE] = min(100.0, max(0.0, (system[0] - before[0]) / (system[1] - before[1]) * 100))
        return result


_sampler = CpuSampler()


def reset() -> None:
    global _sampler
    _sampler = CpuSampler()


def _opaque(key: str) -> str:
    return hashlib.blake2b(key.encode("utf-8"), key=_ID_SALT, digest_size=8).hexdigest()


def _app_name(image: str) -> str:
    return image[:-4] if image.lower().endswith(".exe") else image


def _desktop() -> Optional[dict[str, Any]]:
    """PID yang hanya diketahui Electron (jendela, tab, terminal), diminta lewat API loopback bertoken proses main."""
    try:
        return browser_tab.rpc("processes", timeout=_DESKTOP_TIMEOUT_SECONDS)
    except browser_tab.TabError:
        return None


def _cli_processes() -> list[tuple[str, int]]:
    """(conversation_id, PID) sesi ``claude`` yang hidup. Membaca bagian privat SDK yang dipin; bila berubah, prosesnya tetap terhitung
    di bawah layanan latar lewat pohon proses."""
    from cli_engine.session_manager import sessions

    found = []
    for conversation_id, entry in list(sessions._entries.items()):
        client = getattr(entry.session, "client", None)
        process = getattr(getattr(client, "_transport", None), "_process", None)
        pid = getattr(process, "pid", None)
        if isinstance(pid, int) and process.returncode is None:
            found.append((conversation_id, pid))
    return found


def _started(entry: Any) -> Optional[float]:
    value = entry.get("startedAt") if isinstance(entry, dict) else None
    return value / 1000 + _REUSE_SLACK_SECONDS if isinstance(value, (int, float)) else None


def _entries(desktop: Optional[dict[str, Any]], key: str) -> list[dict[str, Any]]:
    rows = (desktop or {}).get(key)
    # PID 0 (renderer yang sudah mati) adalah "System Idle Process", bukan milik Works.
    return [row for row in rows if isinstance(row, dict) and isinstance(row.get("pid"), int) and row["pid"] > 0] if isinstance(rows, list) else []


def _session_busy(conversation_id: str) -> bool:
    from cli_engine.session_manager import sessions
    from run_manager import manager

    entry = sessions._entries.get(conversation_id)
    return bool(entry and entry.busy) or manager.active_for(conversation_id)


def collect_roots(procs: list[process_table.Proc], desktop: Optional[dict[str, Any]], whatsapp: Any = None) -> list[Root]:
    """Urutan penting: untuk PID yang sama, root pertama menang (tab sebelum jendela)."""
    table = {row.pid: row for row in procs}
    roots: list[Root] = []

    def add(pid: int, group: str, key: str, before: Optional[float] = None, *, name: str = "", conversation_id: Optional[str] = None,
            target: Optional[str] = None, busy: bool = False) -> None:
        row = table.get(pid)
        if row is not None:
            roots.append(Root(pid, group, key, name or _app_name(row.name), before, conversation_id, target, busy))

    tabs = _entries(desktop, "tabs")
    busy_tabs = {tab["pid"] for tab in tabs if tab.get("busy")}  # satu baris per PID, jadi sibuknya digabung
    for tab in tabs:
        add(tab["pid"], "browser", f"tab:{tab.get('id')}", name="Browser tab", target=str(tab.get("id")), busy=tab["pid"] in busy_tabs)
    for terminal in _entries(desktop, "terminals"):
        add(terminal["pid"], "terms", f"terminal:{terminal.get('id')}", _started(terminal), target=str(terminal.get("id")), busy=bool(terminal.get("busy")))
    for info in list(process_manager._processes.values()):
        if info.status == "running":
            add(info.process.pid, "agents", f"process:{info.id}", info.started_at + _REUSE_SLACK_SECONDS, name=info.label,
                conversation_id=info.conversation_id, target=info.conversation_id, busy=True)
    for conversation_id, pid in _cli_processes():
        add(pid, "agents", f"session:{conversation_id}", name="Claude", conversation_id=conversation_id, target=conversation_id,
            busy=_session_busy(conversation_id))
    browser = browser_control._process
    if browser is not None and browser.poll() is None:
        add(browser.pid, "browser", "browser", name="Agent browser", busy=True)
    sidecar = getattr(whatsapp, "sidecar", None)
    if sidecar is not None and sidecar.alive:
        add(sidecar.process.pid, "works", "sidecar", name="WhatsApp sidecar")
    add(os.getpid(), "works", "service", name="Background service")
    windows = _entries(desktop, "windows")
    for window in windows:
        add(window["pid"], "works", "window", _started(window), name="Works window")
    own = table.get(os.getpid())
    parent = os.environ.get("WORKS_PARENT_PID", "")
    if not windows and own is not None and parent.isdigit():
        # Tanpa jawaban desktop: induk layanan ini tetap dikenal sebagai Works.
        add(int(parent), "works", "window", own.created, name="Works window")

    # RM-4: Ollama/LM Studio berjalan sendiri, juga bila Works yang menyalakannya. Yang dijalankan dari terminal/agen tetap di sana.
    claims = attribute(procs, roots)
    for row in procs:
        app = _MODEL_APPS.get(row.name.lower())
        if app and (row.pid not in claims or claims[row.pid].group == "works"):
            roots.insert(0, Root(row.pid, "models", f"model:{app}", app))
    return roots


def _chat(conversation_id: Optional[str]) -> tuple[Optional[dict[str, str]], Optional[dict[str, str]]]:
    """(chat, Team) pemilik proses; (None, None) bila tanpa chat atau chat-nya sudah dihapus."""
    conversation = chat_data.get_conversation(conversation_id) if conversation_id else None
    if conversation is None:
        return None, None
    team = bot_teams.get_team(conversation.get("team_id") or "")
    return ({"id": conversation["id"], "title": conversation.get("title") or "New chat"},
            {"id": team["id"], "name": team["name"]} if team else None)


def _total_cpu(pids: list[int], cpu: Optional[dict[int, float]]) -> Optional[float]:
    return None if cpu is None else round(sum(cpu.get(pid, 0.0) for pid in pids), 1)


def _rows(procs: list[process_table.Proc], claims: dict[int, Root], cpu: Optional[dict[int, float]]) -> list[tuple[Root, dict[str, Any], float]]:
    """(root, baris, waktu mulai proses kepala) per baris tampilan Works. Stop (36.10b) memakai root dan waktu mulainya."""
    groups: dict[tuple[str, str], list[process_table.Proc]] = {}
    heads: dict[tuple[str, str], Root] = {}
    for row in procs:
        root = claims.get(row.pid)
        if root is not None:
            groups.setdefault((root.group, root.key), []).append(row)
            heads[root.group, root.key] = root
    created = {row.pid: row.created for row in procs}
    found = []
    for identity, members in sorted(groups.items()):
        root = heads[identity]
        kind = root.key.partition(":")[0]
        chat, team = _chat(root.conversation_id)
        # Terminal tidak pernah "Not in use": tanpa tab hanya PTY kartu "Run code" yang hidup (§8.3), dan itu sedang dipakai.
        unused = kind in ("process", "session") and bool(root.conversation_id) and chat is None
        stoppable = kind in _STOPPABLE_KINDS
        # shortcut: terminal yang sibuk dengan perintah bawaan shell (tanpa proses anak) terbaca menganggur; perlu shell integration bila jadi soal.
        # Sesi CLI tidak memulai server MCP (strict_mcp_config tanpa mcp_servers), jadi anaknya adalah pekerjaan.
        busy = root.busy or (kind in ("terminal", "session") and len(members) > 1)
        found.append((root, {
            "id": _opaque(root.key), "group": root.group, "kind": kind, "name": root.name,
            "cpu": _total_cpu([row.pid for row in members], cpu), "memory": sum(row.private_ws for row in members),
            "processes": len(members), "team": team, "chat": chat, "target": root.target,
            "stoppable": stoppable, "confirm": stoppable and busy and not (unused and kind == "process"), "unused": unused,
        }, created[root.pid]))
    return found


def works_view(procs: list[process_table.Proc], claims: dict[int, Root], cpu: Optional[dict[int, float]], total_memory: int) -> dict[str, Any]:
    rows = [row for _, row, _ in _rows(procs, claims, cpu)]
    mine = [row for row in procs if row.pid in claims]
    # committed_memory memicu peringatan RM-6: Ollama/LM Studio berjalan sendiri (RM-4) dan tidak bisa di-Stop, jadi tidak dihitung.
    return {"total_memory": total_memory, "memory": sum(row.private_ws for row in mine),
            "committed_memory": sum(row.private_bytes for row in mine if claims[row.pid].group != "models"), "cpu": _total_cpu([row.pid for row in mine], cpu), "rows": rows}


def pc_view(procs: list[process_table.Proc], claims: dict[int, Root], cpu: Optional[dict[int, float]], total: int, available: int) -> dict[str, Any]:
    """Semua program menurut nama aplikasi. Yang dijalankan Works menjadi satu baris "Works" (rinciannya ada di tampilan Works)."""
    apps: dict[tuple[str, str], list[process_table.Proc]] = {}
    for row in procs:
        root = claims.get(row.pid)
        if root is not None and root.group != "models":
            identity = ("works", "Works")
        else:
            name = _app_name(row.name) or "Unknown"
            section = "windows" if row.session_id == 0 or name.lower() in _SHELL_APPS or name.lower() in _WINDOWS_NAMES else "apps"
            identity = (section, _WINDOWS_NAMES.get(name.lower(), name))
        apps.setdefault(identity, []).append(row)
    rows = [{"id": _opaque(f"app:{section}:{name.lower()}"), "name": name, "section": section, "processes": len(members),
             "cpu": _total_cpu([row.pid for row in members], cpu), "memory": sum(row.private_ws for row in members)}
            for (section, name), members in apps.items()]
    used = total - available
    by_section = {section: sum(row["memory"] for row in rows if row["section"] == section) for section in ("works", "apps", "windows")}
    # Memori bersama, cache, dan kernel tidak dimiliki proses mana pun.
    other = max(0, used - sum(by_section.values()))
    rows.append({"id": _opaque("app:other"), "name": "Other Windows memory", "section": "windows", "processes": 0, "cpu": None, "memory": other})
    rows.sort(key=lambda row: (-row["memory"], row["name"].lower()))
    return {"total": total, "used": used, "available": available, "percent": round(used / total * 100, 1), "works": by_section["works"],
            "other_apps": by_section["apps"], "windows": by_section["windows"] + other,
            "cpu": None if cpu is None or MACHINE not in cpu else round(cpu[MACHINE], 1), "rows": rows}


def snapshot(view: str, whatsapp: Any = None) -> dict[str, Any]:
    """Satu pembacaan untuk ``view`` "works" atau "pc". ``LayoutError`` diteruskan ke pemanggil."""
    desktop = _desktop()
    procs = process_table.read()
    system = process_table.system_times()
    total, available = process_table.memory_status()
    cpu = _sampler.percent(procs, time.monotonic(), os.cpu_count() or 1, system)
    claims = attribute(procs, collect_roots(procs, desktop, whatsapp))
    body = works_view(procs, claims, cpu, total) if view == "works" else pc_view(procs, claims, cpu, total, available)
    return {"view": view, "desktop": desktop is not None, **body}


def current(whatsapp: Any = None) -> list[tuple[Root, dict[str, Any], float]]:
    """Baris Works dari pembacaan baru, untuk Stop. Tidak menyentuh sampel CPU. ``LayoutError`` diteruskan ke pemanggil."""
    desktop = _desktop()
    procs = process_table.read()
    return _rows(procs, attribute(procs, collect_roots(procs, desktop, whatsapp)), None)
