"""Rollback giliran dari checkpoint (Fase 15.1-e): daftar giliran dan berkasnya, diff pemulihan, dan pemulihan satu atau semua berkas.

Sumber datanya tabel ``checkpoints`` + blob ber-hash (``store/checkpoints.py``, 15.1-d). Satu "giliran" = satu tugas agent (``task_id``); berkas yang
diubah beberapa kali dalam satu giliran dipulihkan ke checkpoint PALING AWAL (keadaan sebelum giliran dimulai). Setiap pemulihan membuat checkpoint-nya
sendiri (``tool = "rollback"``) sehingga rollback pun dapat diurungkan. Hanya berkas di folder ``readwrite`` yang masih diizinkan yang disentuh.
Efek shell yang tidak tercatat (berkas tidak disebut dalam perintah, atau di luar folder izin) tidak dapat dipulihkan dari sini.
"""

from __future__ import annotations

import difflib
import errno
import hashlib
import logging
import os
import stat
import tempfile
import uuid
from pathlib import Path
from typing import Any, Optional

import permissions as permissions_module
import tools_local
import upload_limits
from permissions import OutsideFolder, PermissionDenied, grant_once, resolve_path
from store import audit, checkpoints, db

logger = logging.getLogger(__name__)

_HASH_CHUNK = 1024 * 1024
DEFAULT_TURNS = 20
_BINARY_SAMPLE_BYTES = 8192
_BINARY_EXTENSIONS = frozenset({
    ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico",
    ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".odp",
    ".zip", ".gz", ".tar", ".7z", ".rar",
    ".mp3", ".wav", ".m4a", ".ogg", ".mp4", ".webm", ".mov",
    ".exe", ".dll", ".pyd", ".woff", ".woff2", ".ttf", ".otf",
    ".sqlite", ".db", ".bin",
})
_BINARY_MAGIC = (
    b"%PDF-",
    b"\x89PNG\r\n\x1a\n",
    b"\xff\xd8\xff",
    b"PK\x03\x04",
    b"GIF87a",
    b"GIF89a",
    b"RIFF",
    b"\x1f\x8b",
    b"SQLite format 3\x00",
)
# Allowlist ekstensi aman untuk pratinjau konten checkpoint (selaras dengan tools_local._SHELL_ARTIFACT_EXTENSIONS).
_CHECKPOINT_CONTENT_MIMES: dict[str, str] = {
    "pdf": "application/pdf",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "ppt": "application/vnd.ms-powerpoint",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "odt": "application/vnd.oasis.opendocument.text",
    "ods": "application/vnd.oasis.opendocument.spreadsheet",
    "odp": "application/vnd.oasis.opendocument.presentation",
    "rtf": "application/rtf",
    "csv": "text/csv; charset=utf-8",
    "tsv": "text/tab-separated-values; charset=utf-8",
    "txt": "text/plain; charset=utf-8",
    "md": "text/markdown; charset=utf-8",
    "json": "application/json",
    "xml": "application/xml",
    "yaml": "text/yaml; charset=utf-8",
    "yml": "text/yaml; charset=utf-8",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
    "bmp": "image/bmp",
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "m4a": "audio/mp4",
    "ogg": "audio/ogg",
    "mp4": "video/mp4",
    "webm": "video/webm",
    "mov": "video/quicktime",
    "zip": "application/zip",
}


# 34.19c: cadangan simpan berkas hanya keluar lewat /api/checkpoints/file-version (berbukti desktop), tidak pernah lewat rollback umum.
_ROW_SQL = "SELECT * FROM checkpoints WHERE id = ? AND tool != 'file_save'"


class CheckpointContentError(Exception):
    """Galat terstruktur saat membaca isi berkas checkpoint untuk pratinjau."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def _trim_utf8_boundary(sample: bytes) -> bytes:
    """Potong 1-3 byte ekor yang mungkin terbelah di tengah urutan multibyte UTF-8 pada batas sampel."""
    if not sample:
        return sample
    cut = len(sample)
    limit = max(0, cut - 3)
    idx = cut - 1
    while idx >= limit and (sample[idx] & 0xC0) == 0x80:
        idx -= 1
    if idx >= limit:
        lead = sample[idx]
        if (lead & 0xE0) == 0xC0:
            expected = 2
        elif (lead & 0xF0) == 0xE0:
            expected = 3
        elif (lead & 0xF8) == 0xF0:
            expected = 4
        else:
            expected = 1
        if cut - idx < expected:
            return sample[:idx]
    return sample


def _buffer_is_binary(buf: bytes) -> bool:
    if not buf:
        return False
    if buf.startswith(_BINARY_MAGIC):
        return True
    head = buf[:_BINARY_SAMPLE_BYTES]
    if b"\x00" in head:
        return True
    sample = _trim_utf8_boundary(head) if len(buf) > _BINARY_SAMPLE_BYTES else head
    try:
        sample.decode("utf-8")
    except UnicodeDecodeError:
        return True
    return False


def _is_binary(path: str, *buffers: bytes) -> bool:
    if Path(path).suffix.lower() in _BINARY_EXTENSIONS:
        return True
    return any(_buffer_is_binary(buf) for buf in buffers)


def _has_link_component(path: Path) -> bool:
    """True bila ``path`` atau salah satu direktori induknya adalah symlink atau junction."""
    current = Path(os.path.abspath(path))
    while True:
        if permissions_module.is_link_like(current):
            return True
        parent = current.parent
        if parent == current:
            return False
        current = parent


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
        turn = turns.setdefault(key, {"id": key, "created_at": row["created_at"], "tools": [], "files": {}, "last_id": row["id"], "side_chat_id": None, "label": None})
        turn["last_id"] = row["id"]
        if row.get("side_chat_id") and not turn["side_chat_id"]:
            turn["side_chat_id"] = row["side_chat_id"]
        if (row.get("label") or row.get("side_chat_id")) and not turn["label"]:
            turn["label"] = row.get("label") or "side chat"
        if row["tool"] not in turn["tools"]:
            turn["tools"].append(row["tool"])
        turn["files"].setdefault(row["path"], row)
    ordered = sorted(turns.values(), key=lambda item: item["last_id"], reverse=True)[: max(1, limit)]
    result = []
    for turn in ordered:
        files = []
        for row in turn["files"].values():
            # komputer lain: daftar ini dimuat otomatis, jadi tidak dilihat; pulihkan/diff (tindakan pengguna) yang membukanya
            status, reason = ("changed", None) if permissions_module.uncontacted(row["path"]) else _status(row)
            files.append(
                {"id": row["id"], "path": row["path"], "existed": bool(row["existed"]), "tool": row["tool"], "size": row["size"], "status": status, **({"reason": reason} if reason else {})}
            )
        entry = {"id": turn["id"], "created_at": turn["created_at"], "tools": turn["tools"], "files": files}
        if turn.get("label"):
            entry["label"] = turn["label"]
        if turn.get("side_chat_id"):
            entry["side_chat_id"] = turn["side_chat_id"]
        result.append(entry)
    return result


def _row(checkpoint_id: int) -> dict[str, Any]:
    row = db.row(_ROW_SQL, (checkpoint_id,))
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
    if Path(path).suffix.lower() in _BINARY_EXTENSIONS:
        return {"diff": None, "binary": True, "truncated": False}
    current = b""
    if os.path.isfile(path):
        if os.path.getsize(path) > tools_local.MAX_READ_BYTES:
            return {"diff": None, "binary": False, "truncated": True, "reason": "too_large"}
        with open(path, "rb") as handle:
            current = handle.read()
    if _is_binary(path, current, restored):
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


def read_content(checkpoint_id: int, conversation_id: str) -> tuple[bytes, str]:
    """Baca isi berkas checkpoint di disk (baca-saja) untuk pratinjau dengan penjagaan TOCTOU penuh (pola 25c.7)."""
    row = _row(checkpoint_id)
    if not row.get("conversation_id") or row["conversation_id"] != conversation_id:
        raise LookupError(f"checkpoint {checkpoint_id} tidak ada")
    raw_path = Path(row["path"])
    if _has_link_component(raw_path):
        logger.warning("pratinjau checkpoint %s ditolak: jalur tautan", checkpoint_id)
        raise CheckpointContentError(403, "unsafe_path", "Symlinks and junctions are not allowed.")
    try:
        resolved = _resolve(str(raw_path))
    except PermissionDenied:
        raise CheckpointContentError(403, "folder_not_allowed", "This folder is not allowed.") from None
    if _has_link_component(resolved):
        logger.warning("pratinjau checkpoint %s ditolak: jalur hasil resolusi bertautan", checkpoint_id)
        raise CheckpointContentError(403, "unsafe_path", "Symlinks and junctions are not allowed.")
    if permissions_module.is_secret_filename(raw_path.name) or tools_local._SENSITIVE_NAME.search(raw_path.name):
        raise CheckpointContentError(403, "unsafe_path", "This file cannot be previewed.")
    extension = raw_path.suffix.lstrip(".").lower()
    media_type = _CHECKPOINT_CONTENT_MIMES.get(extension)
    if media_type is None:
        raise CheckpointContentError(415, "unsupported_file_type", "This file type cannot be previewed.")
    limit = upload_limits.MAX_UPLOAD_FILE_BYTES
    open_kwargs: dict[str, Any] = {"opener": tools_local._nofollow_opener} if hasattr(os, "O_NOFOLLOW") else {}
    try:
        before_stat = os.lstat(raw_path)
        if not tools_local._same_regular_file(before_stat, raw_path):
            logger.warning("pratinjau checkpoint %s ditolak: bukan berkas biasa sebelum dibuka", checkpoint_id)
            raise CheckpointContentError(403, "unsafe_path", "The checkpoint target is not a regular file.")
        with open(raw_path, "rb", **open_kwargs) as handle:
            opened = os.fstat(handle.fileno())
            if not stat.S_ISREG(opened.st_mode):
                logger.warning("pratinjau checkpoint %s ditolak: pegangan bukan berkas biasa", checkpoint_id)
                raise CheckpointContentError(403, "unsafe_path", "The checkpoint target is not a regular file.")
            if (
                not os.path.samestat(opened, before_stat)
                or _has_link_component(raw_path)
                or not tools_local._same_regular_file(opened, raw_path)
            ):
                logger.warning("pratinjau checkpoint %s ditolak: berkas berubah saat dibuka", checkpoint_id)
                raise CheckpointContentError(403, "unsafe_path", "The file changed while being opened.")
            try:
                _resolve(os.path.realpath(raw_path))
            except PermissionDenied:
                raise CheckpointContentError(403, "folder_not_allowed", "This folder is not allowed.") from None
            data = handle.read(limit + 1)
    except CheckpointContentError:
        raise
    except FileNotFoundError:
        raise CheckpointContentError(404, "file_not_found", "File not found.") from None
    except OSError as exc:
        if getattr(exc, "errno", None) == errno.ELOOP:
            logger.warning("pratinjau checkpoint %s ditolak: ELOOP", checkpoint_id)
            raise CheckpointContentError(403, "unsafe_path", "Symlinks and junctions are not allowed.") from None
        logger.warning("pratinjau checkpoint %s gagal dibaca: %s", checkpoint_id, type(exc).__name__)
        raise CheckpointContentError(403, "unsafe_path", "The file could not be read safely.") from None
    if len(data) > limit:
        raise CheckpointContentError(413, "file_too_large", "This file is too large to preview.")
    return data, media_type


def restore(checkpoint_ids: list[int]) -> dict[str, Any]:
    """Pulihkan berkas dari checkpoint. Id pada berkas yang sama: yang paling awal dipakai. Mengembalikan ``{restored: [...], skipped: [...]}``."""
    if not checkpoint_ids or not all(isinstance(item, int) and not isinstance(item, bool) for item in checkpoint_ids):
        raise ValueError("checkpoint_ids harus berupa daftar bilangan bulat yang tidak kosong")
    restored: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    chosen: dict[str, dict[str, Any]] = {}
    for checkpoint_id in sorted(set(checkpoint_ids)):
        row = db.row(_ROW_SQL, (checkpoint_id,))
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
