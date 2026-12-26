"""Gerbang penambahan folder (keputusan pemilik 24 Des 2026): folder izin dan folder kerja baru butuh bukti dari dialog Windows.

Bukti = HMAC atas (jenis, akses, jalur kanonik, percakapan, kedaluwarsa, nonce) dengan rahasia yang hanya dimiliki proses utama Electron dan
backend (``apps/desktop/src/folder-confirm.mjs``). Renderer memegang token lokal yang sama dengan UI, tetapi tidak memegang rahasia ini.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Optional

import local_access
from permissions import _is_within, _original_case
from store import audit, chat_data, db

# Dibaca sekali lalu dibuang dari lingkungan supaya tidak pernah terwariskan ke proses anak.
_SECRET = os.environ.pop("WORKS_FOLDER_CONFIRM_SECRET", "")
MAX_TTL_SECONDS = 120
MAX_OUTSIDE_SHOWN = 10  # jalur luar folder per dialog (layar 720 px); lebih dari ini tidak bisa disetujui
_BIDI = re.compile("[\x00-\x1f\x7f؜‎‏‪-‮⁦-⁩]")
_used: dict[str, int] = {}
# kartu akses luar folder yang sudah dikonfirmasi lewat dialog: id kartu -> (lingkup, akses, sidik tindakan, kedaluwarsa, jalur luar yang ditampilkan)
_confirmed: dict[str, tuple[str, str, str, int, frozenset[str]]] = {}
_lock = threading.Lock()


class GateError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _refused(message: str) -> GateError:
    return GateError(400, "folder_not_allowed", message)


def resolve(path: str) -> str:
    """Jalur akhir (junction dan nama pendek diselesaikan) bila boleh diizinkan sama sekali, walau nanti dikonfirmasi."""
    if not isinstance(path, str) or not path.strip() or _BIDI.search(path):
        raise _refused("Path is not valid.")
    if not os.path.isabs(os.path.expanduser(path)):
        raise _refused("Path must be absolute.")
    real = _original_case(path)
    for candidate in (path, real):
        if candidate.startswith(("\\\\", "//")):
            raise _refused("Network (UNC) folders cannot be allowed.")
    if _BIDI.search(real):
        raise _refused("Path is not valid.")
    if chat_data._drive_type(real) not in (chat_data.DRIVE_FIXED, chat_data.DRIVE_REMOVABLE):  # noqa: SLF001
        raise _refused("Network or unknown drives cannot be allowed.")
    if not os.path.isdir(real):
        raise _refused("Folder does not exist.")
    canonical = audit.normalize(real)
    if Path(canonical).parent == Path(canonical):
        raise _refused("A whole drive cannot be allowed; choose a specific folder.")
    windows = audit.normalize(os.environ.get("SystemRoot") or "C:/Windows")
    data = audit.normalize(str(db.data_dir()))
    home = audit.normalize("~")
    # "guarded di dalam canonical" = folder itu sendiri atau induknya (C:\Users, AppData): mengizinkannya ikut membuka yang dijaga.
    if any(_is_within(guarded, canonical) for guarded in (windows, data, home)) or any(_is_within(canonical, guarded) for guarded in (windows, data)):
        raise _refused("Your user folder, Windows, and Works data cannot be allowed. Choose a more specific folder.")
    return real


def covered(path: str, access: str, grants: Optional[list[dict[str, Any]]] = None) -> bool:
    """True bila ``path`` berada di dalam folder izin dengan akses yang tidak lebih sempit dari ``access``."""
    canonical = audit.normalize(path)
    rows = audit.list_folders() if grants is None else grants
    return any(_is_within(canonical, row["path"]) and (access == "read" or row["access"] == "readwrite") for row in rows)


def needs_confirmation(kind: str, real: str, access: str) -> bool:
    if kind == "work":
        return not covered(real, "readwrite")
    # Baris izin baru selalu dikonfirmasi (walau di dalam induk yang diizinkan): ia tetap berlaku sesudah induknya dicabut.
    canonical = audit.normalize(real)
    return not any(row["path"] == canonical and (access == "read" or row["access"] == "readwrite") for row in audit.list_folders())


def _proof_ok(proof: Any, kind: str, access: str, subject: str, bound_to: str) -> bool:
    if not _SECRET or not isinstance(proof, dict):
        return False
    nonce, exp, mac = proof.get("nonce"), proof.get("exp"), proof.get("mac")
    if not (isinstance(nonce, str) and nonce and isinstance(exp, int) and isinstance(mac, str)):
        return False
    now = int(time.time())
    if not now < exp <= now + MAX_TTL_SECONDS:
        return False
    message = "\n".join([kind, access, subject, bound_to, str(exp), nonce])
    expected = hmac.new(_SECRET.encode(), message.encode("utf-8", "surrogatepass"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected.encode(), mac.encode("utf-8", "surrogatepass")):
        return False
    with _lock:
        for old in [key for key, until in _used.items() if until <= now]:
            del _used[old]
        if nonce in _used:
            return False
        _used[nonce] = exp
    return True


def file_save_confirmed(path: str, proof: Any) -> bool:
    """34.19c: permintaan cadangan/versi berkas sah dari proses utama. Bukti sekali pakai, terikat pada ``path`` dan jenis ``file_save``."""
    if not _SECRET and local_access.disabled():  # sakelar pengembangan yang sama dengan ``authorize``
        return True
    return _proof_ok(proof, "file_save", "readwrite", path, "")


def _record(kind: str, decision: str, summary: str, path: str, access: str, conversation_id: str) -> None:
    audit.record_quietly(
        "work_folder" if kind == "work" else "allowed_folders", "admin", decision, summary=summary,
        detail={"path": path[:500], "access": access}, conversation_id=conversation_id or None, actor="user",
    )


def snapshot(conn: Any) -> tuple[list[dict[str, str]], dict[str, str], dict[str, set[tuple[str, str]]]]:
    """Izin yang berlaku SEBELUM database ditimpa; yang tidak terbaca dianggap tidak ada."""
    try:
        grants = [{"path": audit.stored(path), "access": access} for path, access in conn.execute("SELECT path, access FROM allowed_folders")]
    except sqlite3.Error:
        grants = []
    try:
        work = {cid: folder for cid, folder in conn.execute("SELECT id, work_folder FROM conversations WHERE work_folder IS NOT NULL")}
    except sqlite3.Error:
        work = {}
    try:
        jobs = {jid: _envelope_folders(raw) for jid, raw in conn.execute("SELECT id, envelope FROM scheduled_jobs WHERE envelope IS NOT NULL")}
    except (sqlite3.Error, ValueError):
        jobs = {}
    return grants, work, jobs


def _envelope_folders(raw: str) -> set[tuple[str, str]]:
    envelope = json.loads(raw)
    return {(key, folder) for key in ("read_folders", "write_folders") for folder in envelope.get(key) or []}


def prune(conn: Any, before: tuple[list[dict[str, str]], dict[str, str], dict[str, set[tuple[str, str]]]]) -> list[str]:
    """Sesudah pemulihan: buang atau sempitkan izin yang tidak berlaku sebelumnya. Mengembalikan jalur yang dilewati."""
    grants, work, jobs = before
    current = {audit.normalize(row["path"]): row["access"] for row in grants}
    skipped: dict[str, str] = {}  # kunci kanonik: satu folder disebut sekali
    try:
        for path, access in conn.execute("SELECT path, access FROM allowed_folders").fetchall():
            now = current.get(audit.normalize(path))
            if now is None:
                conn.execute("DELETE FROM allowed_folders WHERE path = ?", (path,))
                skipped[audit.normalize(path)] = path
            elif access == "readwrite" and now != "readwrite":
                conn.execute("UPDATE allowed_folders SET access = 'read' WHERE path = ?", (path,))
                skipped[audit.normalize(path)] = path
    except sqlite3.OperationalError:
        pass  # cadangan lama tanpa tabel ini tidak membawa izin
    try:
        for cid, folder in conn.execute("SELECT id, work_folder FROM conversations WHERE work_folder IS NOT NULL").fetchall():
            if cid in work and audit.normalize(work[cid]) == audit.normalize(folder):
                continue
            if not covered(folder, "readwrite", grants):
                conn.execute("UPDATE conversations SET work_folder = NULL WHERE id = ?", (cid,))
                skipped[audit.normalize(folder)] = folder
    except sqlite3.OperationalError:
        pass  # cadangan lama tanpa kolom ini
    try:
        # Folder amplop dari cadangan yang tidak diizinkan DAN tidak ada di jadwal itu sebelum dipulihkan (mis. sudah dicabut): buang.
        for jid, raw in conn.execute("SELECT id, envelope FROM scheduled_jobs WHERE envelope IS NOT NULL").fetchall():
            envelope = json.loads(raw)
            dropped = []
            for key, access in (("read_folders", "read"), ("write_folders", "readwrite")):
                keep = []
                for folder in envelope.get(key) or []:
                    (keep if (key, folder) in jobs.get(jid, set()) or covered(folder, access, grants) else dropped).append(folder)
                envelope[key] = keep
            if dropped:
                conn.execute("UPDATE scheduled_jobs SET envelope = ?, envelope_hash = NULL, envelope_approved_at = NULL WHERE id = ?", (json.dumps(envelope, ensure_ascii=False), jid))
                skipped.update({audit.normalize(folder): folder for folder in dropped})
    except (sqlite3.OperationalError, ValueError):
        pass  # cadangan lama tanpa tabel atau kolom ini, atau amplop rusak (tidak pernah dimuat saat run)
    return sorted(skipped.values())


def declined(kind: str, path: str, access: str, conversation_id: str = "") -> None:
    _record(kind, "denied", "konfirmasi folder dibatalkan", path, access, conversation_id)


def authorize(kind: str, path: str, access: str, proof: Any = None, conversation_id: str = "") -> str:
    """Jalur akhir bila penambahan sah; selain itu ``GateError`` (tercatat di audit). ``kind``: ``allowed`` atau ``work``."""
    try:
        if access not in ("read", "readwrite"):
            raise _refused("access must be 'read' or 'readwrite'")
        real = resolve(path)
    except GateError as exc:
        _record(kind, "denied", f"folder ditolak: {exc.message}", str(path), access, conversation_id)
        raise
    if not needs_confirmation(kind, real, access):
        return real
    # Tanpa rahasia = tidak dijalankan aplikasi desktop (tes, pengembangan backend saja): hanya sakelar lama yang membuka, dan
    # ``backendEnv`` selalu membuangnya serta selalu mengisi rahasia.
    if not _SECRET and local_access.disabled():
        return real
    if not _proof_ok(proof, kind, access, audit.normalize(real), conversation_id):
        _record(kind, "denied", "folder ditolak: tanpa konfirmasi Windows yang sah", real, access, conversation_id)
        raise GateError(403, "folder_confirmation_required", "Confirm this folder in the Works desktop app.")
    if kind == "work":
        _record(kind, "approved", "folder kerja dikonfirmasi lewat dialog Windows", real, access, conversation_id)
    return real


# --- kartu akses berkas di luar folder izin (paket B, keputusan pemilik 24 Des 2026) ---------------------------------


def card_info(approval: Any, conversation_id: Optional[str]) -> Optional[dict[str, Any]]:
    """Isi dialog untuk kartu yang hanya boleh disetujui di komputer, atau None untuk kartu lain. ``subject`` mengikat jalur akhir."""
    import approval_policy
    import permissions
    import tools_local

    if not isinstance(approval, dict):
        return None
    tool, args = approval.get("tool"), approval.get("args") if isinstance(approval.get("args"), dict) else {}
    folder = None
    if tool == "outside_access":
        name, inner = str(args.get("tool") or ""), args.get("args") if isinstance(args.get("args"), dict) else {}
        keys = [_original_case(path) for path in tools_local._paths_of(name, inner) if path]
        access = "readwrite" if args.get("access") == "readwrite" else "read"
        unique = list(dict.fromkeys(keys))
        flagged = {audit.normalize(str(path)) for path in args.get("paths") or []}  # yang membuat kartu ini muncul (termasuk lingkup Bot)
        outside = [path for path in unique if audit.normalize(path) in flagged or not permissions.inside_allowed(path, access, conversation_id)]
        inside = len(unique) - len(outside)
        action = f"{tools_local.OUTSIDE_ACTIONS.get(name, name)} outside your allowed folders"
        scopes = ["once"]
        if isinstance(args.get("grant_dir"), str):
            folder, scopes = _original_case(args["grant_dir"]), ["once", "session"]
            keys = keys + [folder]
    elif tool == "move_files" and approval_policy.touches_outside(args, conversation_id):
        name = ""
        pairs = [[_original_case(str(item.get(key) or "")) for key in ("from", "to")] for item in args.get("moves") or [] if isinstance(item, dict)]
        keys = [path for pair in pairs for path in pair]
        leaves = [any(not permissions.inside_allowed(path, "readwrite", conversation_id) for path in pair) for pair in pairs]
        outside = [f"{source} -> {dest}" for (source, dest), out in zip(pairs, leaves) if out]
        inside = len(pairs) - len(outside)
        access, scopes = "readwrite", ["once"]
        action = f"Move {len(pairs)} file(s), some outside your allowed folders"
    else:
        return None
    subject = hashlib.sha256("\n".join([tool, name, *(audit.normalize(key) for key in keys)]).encode("utf-8", "surrogatepass")).hexdigest()
    return {"action": action, "outside": outside, "inside": inside, "folder": folder, "access": access, "scopes": scopes, "subject": subject}


def dialog_info(approval: Any, conversation_id: Optional[str]) -> dict[str, Any]:
    """``card_info`` untuk dialog: kartu yang jalur luarnya tidak muat ditolak utuh, tidak pernah ditampilkan sebagian."""
    info = card_info(approval, conversation_id)
    if info is None:
        raise GateError(404, "card_not_found", "This card does not need a confirmation.")
    if len(info["outside"]) > MAX_OUTSIDE_SHOWN:
        raise GateError(400, "too_many_outside_paths", f"This action touches {len(info['outside'])} paths outside your allowed folders; one dialog can show {MAX_OUTSIDE_SHOWN}. Split the action into smaller ones.")
    return info


def confirm_card(pending_id: str, approval: Any, conversation_id: Optional[str], scope: str, proof: Any) -> None:
    """Catat konfirmasi dialog untuk satu kartu dan satu lingkup. Bukti salah = ``GateError`` (tercatat)."""
    info = dialog_info(approval, conversation_id)
    if scope not in info["scopes"]:
        raise GateError(400, "invalid_scope", "This card does not offer that choice.")
    if not _proof_ok(proof, f"card:{scope}", info["access"], info["subject"], pending_id):
        audit.record_quietly("outside_access", "admin", "denied", summary="kartu ditolak: tanpa konfirmasi Windows yang sah", detail={"scope": scope}, conversation_id=conversation_id, actor="user")
        raise GateError(403, "desktop_confirmation_required", "Approve this on your computer.")
    _confirmed[pending_id] = (scope, info["access"], info["subject"], proof["exp"], frozenset(info["outside"]))


def card_confirmed(pending_id: Optional[str], approval: Any, conversation_id: Optional[str], scope: Optional[str] = None, *, consume: bool = False) -> bool:
    """True bila kartu tidak butuh dialog, atau dialognya sudah dikonfirmasi untuk tindakan ini. ``scope`` None = lingkup apa pun."""
    info = card_info(approval, conversation_id)
    if info is None or (not _SECRET and local_access.disabled()):  # sakelar pengembangan yang sama dengan ``authorize``
        return True
    with _lock:
        entry = _confirmed.get(pending_id or "")
        if entry is None or (scope is not None and entry[0] != scope) or entry[1:3] != (info["access"], info["subject"]) or entry[3] <= int(time.time()) or not entry[4].issuperset(info["outside"]):  # izin dicabut sesudah dialog
            return False
        if consume:
            del _confirmed[pending_id]
    return True
