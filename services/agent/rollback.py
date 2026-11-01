"""Rollback giliran dari checkpoint (Fase 15.1-e): daftar giliran dan berkasnya, diff pemulihan, dan pemulihan satu atau semua berkas.

Sumber datanya tabel ``checkpoints`` + blob ber-hash (``store/checkpoints.py``, 15.1-d). Satu "giliran" = satu tugas agent (``task_id``); berkas yang
diubah beberapa kali dalam satu giliran dipulihkan ke checkpoint PALING AWAL (keadaan sebelum giliran dimulai). Setiap pemulihan membuat checkpoint-nya
sendiri (``tool = "rollback"``) sehingga rollback pun dapat diurungkan. Hanya berkas di folder ``readwrite`` yang masih diizinkan yang disentuh.
Efek shell yang tidak tercatat (berkas tidak disebut dalam perintah, atau di luar folder izin) tidak dapat dipulihkan dari sini.
"""

from __future__ import annotations

import difflib
import hashlib
import logging
import os
import tempfile
import uuid
from pathlib import Path
from typing import Any, Optional

import tools_local
from permissions import OutsideFolder, PermissionDenied, grant_once, resolve_path
from store import audit, checkpoints, db

logger = logging.getLogger(__name__)

_HASH_CHUNK = 1024 * 1024
DEFAULT_TURNS = 20


def _file_sha256(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while chunk := handle.read(_HASH_CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


def _resolve(path: str):
    """Jalur checkpoint: folder izin, atau jalur luar folder yang dulu disetujui lewat kartu (16b; pemulihan ini tindakan pengguna). Jalur terlarang tetap ditolak."""
    try:
        return resolve_path(path, "readwrite")
    except OutsideFolder:
        with grant_once([path]):
            return resolve_path(path, "readwrite")


def _status(row: dict[str, Any]) -> tuple[str, Optional[str]]:
    """(status, alasan): ``changed`` bisa dipulihkan, ``unchanged`` sudah sama dengan checkpoint, ``unavailable`` tidak bisa (alasannya diberikan)."""
    try:
        _resolve(row["path"])
    except PermissionDenied:
        return "unavailable", "folder_not_allowed"
    exists = os.path.isfile(row["path"])
    if not row["existed"]:
        return ("changed" if exists else "unchanged"), None
    if not row["blob_hash"]:
        return "unavailable", "no_copy"
    if not checkpoints.blob_exists(row["blob_hash"]):
        return "unavailable", "blob_missing"
    if not exists:
        return "changed", None
    if os.path.getsize(row["path"]) != row["size"]:
        return "changed", None
    return ("unchanged" if _file_sha256(row["path"]) == row["blob_hash"] else "changed"), None


def list_turns(conversation_id: str, limit: int = DEFAULT_TURNS) -> list[dict[str, Any]]:
    """Giliran percakapan ini, terbaru dulu; tiap berkas memakai checkpoint paling awal di giliran itu."""
    rows = db.rows("SELECT * FROM checkpoints WHERE conversation_id = ? ORDER BY id", (conversation_id,))
    turns: dict[str, dict[str, Any]] = {}
    for row in rows:
        key = row["task_id"] or f"cp-{row['id']}"
        turn = turns.setdefault(key, {"id": key, "created_at": row["created_at"], "tools": [], "files": {}, "last_id": row["id"]})
        turn["last_id"] = row["id"]
        if row["tool"] not in turn["tools"]:
            turn["tools"].append(row["tool"])
        turn["files"].setdefault(row["path"], row)
    ordered = sorted(turns.values(), key=lambda item: item["last_id"], reverse=True)[: max(1, limit)]
    result = []
    for turn in ordered:
        files = []
        for row in turn["files"].values():
            status, reason = _status(row)
            files.append(
                {"id": row["id"], "path": row["path"], "existed": bool(row["existed"]), "tool": row["tool"], "size": row["size"], "status": status, **({"reason": reason} if reason else {})}
            )
        result.append({"id": turn["id"], "created_at": turn["created_at"], "tools": turn["tools"], "files": files})
    return result


def _row(checkpoint_id: int) -> dict[str, Any]:
    row = db.row("SELECT * FROM checkpoints WHERE id = ?", (checkpoint_id,))
    if not row:
        raise LookupError(f"checkpoint {checkpoint_id} tidak ada")
    return row


def diff_for(checkpoint_id: int) -> dict[str, Any]:
    """Diff dari isi SEKARANG ke isi yang akan dipulihkan (baris ``-`` = yang akan hilang, ``+`` = yang kembali). Biner atau terlalu besar: tanpa diff."""
    row = _row(checkpoint_id)
    path = row["path"]
    try:
        _resolve(path)  # diff membuka isi berkas: izin diperiksa seperti saat memulihkan (21.6-10, H-21)
    except PermissionDenied:
        return {"diff": None, "binary": False, "truncated": False, "reason": "folder_not_allowed"}
    if row["existed"] and not row["blob_hash"]:
        return {"diff": None, "binary": False, "truncated": False, "reason": "no_copy"}
    try:
        restored = checkpoints.read_blob(row["blob_hash"]) if row["existed"] else b""
    except (OSError, ValueError):
        return {"diff": None, "binary": False, "truncated": False, "reason": "blob_missing"}
    current = b""
    if os.path.isfile(path):
        if os.path.getsize(path) > tools_local.MAX_READ_BYTES:
            return {"diff": None, "binary": False, "truncated": True, "reason": "too_large"}
        with open(path, "rb") as handle:
            current = handle.read()
    if b"\x00" in current[:8192] or b"\x00" in restored[:8192]:
        return {"diff": None, "binary": True, "truncated": False}
    name = tools_local._display_path(Path(path))
    lines = difflib.unified_diff(
        current.decode("utf-8", errors="replace").splitlines(keepends=True),
        restored.decode("utf-8", errors="replace").splitlines(keepends=True),
        fromfile=f"a/{name}",
        tofile=f"b/{name}",
        n=3,
    )
    text = "".join(line if line.endswith("\n") else line + "\n" for line in lines)
    truncated = len(text) > tools_local.MAX_READ_CHARS
    return {"diff": text[: tools_local.MAX_READ_CHARS] + ("\n… (diff dipotong)\n" if truncated else ""), "binary": False, "truncated": truncated}


def restore(checkpoint_ids: list[int]) -> dict[str, Any]:
    """Pulihkan berkas dari checkpoint. Id pada berkas yang sama: yang paling awal dipakai. Mengembalikan ``{restored: [...], skipped: [...]}``."""
    if not checkpoint_ids or not all(isinstance(item, int) and not isinstance(item, bool) for item in checkpoint_ids):
        raise ValueError("checkpoint_ids harus berupa daftar bilangan bulat yang tidak kosong")
    restored: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    chosen: dict[str, dict[str, Any]] = {}
    for checkpoint_id in sorted(set(checkpoint_ids)):
        row = db.row("SELECT * FROM checkpoints WHERE id = ?", (checkpoint_id,))
        if not row:
            skipped.append({"id": checkpoint_id, "path": None, "reason": "not_found"})
            continue
        chosen.setdefault(row["path"], row)
    batch = f"rollback:{uuid.uuid4().hex[:8]}"
    for row in chosen.values():
        outcome = _restore_one(row, batch)
        (skipped if "reason" in outcome else restored).append(outcome)
    return {"restored": restored, "skipped": skipped}


def _restore_one(row: dict[str, Any], batch: str) -> dict[str, Any]:
    info = {"id": row["id"], "path": row["path"]}
    try:
        target = _resolve(row["path"])
    except PermissionDenied:
        return {**info, "reason": "folder_not_allowed"}
    status, reason = _status(row)
    if status == "unavailable":
        return {**info, "reason": reason}
    if status == "unchanged":
        return {**info, "action": "unchanged"}
    if row["existed"]:
        try:
            data = checkpoints.read_blob(row["blob_hash"])
        except (OSError, ValueError):
            return {**info, "reason": "blob_missing"}
    elif target.exists() and not target.is_file():
        return {**info, "reason": "not_a_file"}
    try:  # keadaan sekarang disimpan dulu supaya rollback bisa diurungkan
        checkpoints.snapshot([target], tool="rollback", conversation_id=row["conversation_id"], task_id=batch, channel="desktop")
    except Exception:  # noqa: BLE001 - tanpa jaring pengaman jangan menimpa apa pun
        return {**info, "reason": "checkpoint_failed"}
    try:
        if row["existed"]:
            target.parent.mkdir(parents=True, exist_ok=True)
            handle, scratch_name = tempfile.mkstemp(dir=target.parent, prefix=target.name + ".works-", suffix=".tmp")  # nama unik: tidak menimpa berkas pengguna (H-23)
            try:
                with os.fdopen(handle, "wb") as out:
                    out.write(data)
                os.replace(scratch_name, target)
            except BaseException:
                try:
                    os.unlink(scratch_name)
                except OSError:
                    pass
                raise
            action = "restored"
        else:
            target.unlink(missing_ok=True)
            action = "deleted"
    except OSError:
        return {**info, "reason": "write_failed"}
    try:
        audit.record("rollback", "write", "executed", summary=f"pulihkan {target.name}", detail={"checkpoint": row["id"], "action": action, "from_tool": row["tool"]}, conversation_id=row["conversation_id"], actor="user")
    except Exception:  # noqa: BLE001 - berkas sudah dipulihkan; audit yang gagal tidak boleh menyembunyikannya (H-22)
        logger.warning("audit rollback gagal untuk checkpoint %s", row["id"])
    return {**info, "action": action}
