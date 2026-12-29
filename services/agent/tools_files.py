"""Operasi berkas untuk tool lokal: daftar, baca, cari, tulis, edit, patch, pindah, bersih-bersih, checkpoint, dan kartu berkas hasil.

Dipecah dari ``tools_local`` (31e.13), yang tetap menjadi pintu lama. Modul ini tidak mengimpor apa pun dari lingkaran impor: ``tools_local`` mengisi
``core`` dengan dirinya, dan setiap nama bersama dibaca sebagai ``core.X`` saat dipanggil, sehingga ``mock.patch("tools_local.X")`` tetap berpengaruh.
"""

from __future__ import annotations

import difflib
import fnmatch
import mimetypes
import os
import re
import shutil
import stat
import unicodedata
from pathlib import Path
from typing import Any, Optional
from types import ModuleType

core: ModuleType  # diisi tools_local


def _list_dir(args: dict) -> dict:
    folder = core.resolve_path(str(args.get("path") or ""), "read")
    if not folder.is_dir():
        return core._error("not_a_directory", "The path is not a folder.")
    entries = []
    for entry in sorted(folder.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))[:core.MAX_LIST_ENTRIES]:
        try:
            size = entry.stat().st_size if entry.is_file() else None
        except OSError:
            size = None
        entries.append({"name": entry.name, "type": "dir" if entry.is_dir() else "file", "size": size})
    core.audit_event("list_dir", "allowed", f"list {folder.name}", {"count": len(entries)})
    return core.untrusted.mark({"path": str(folder), "entries": entries, "truncated": len(entries) >= core.MAX_LIST_ENTRIES}, f"folder:{folder}")


def _int_arg(value: Any, default: int, low: int, high: int) -> int:
    """Bilangan bulat dari argumen model: bukan angka -> bawaan, di luar rentang -> dijepit."""
    try:
        number = int(value)
    except (TypeError, ValueError):
        return default
    return min(max(number, low), high)


def _numbered(text: str, first_line: int) -> str:
    """Isi dengan nomor baris (``     12<tab>teks``); akhir baris asli dibuang, baris digabung dengan ``\\n``."""
    return "\n".join(f"{first_line + index:>6}\t{line.rstrip(chr(13) + chr(10))}" for index, line in enumerate(text.splitlines(keepends=True)))


def _read_file(args: dict) -> dict:
    path = core.resolve_path(str(args.get("path") or ""), "read")
    if not path.exists():
        return core._error("not_found", "The path does not exist.")
    if not path.is_file():
        return core._error("not_a_file", "The path is not a file.")
    paged = args.get("offset") is not None or args.get("limit") is not None
    # Batas karakter bawaan: 20.000 untuk panggilan lama; panggilan berhalaman dibatasi barisnya (limit), karakternya sampai batas maksimum.
    default_chars = core.MAX_READ_CHARS if paged else core.DEFAULT_READ_CHARS
    char_limit = core._int_arg(args.get("max_chars") or default_chars, default_chars, 1, core.MAX_READ_CHARS)
    offset = core._int_arg(args.get("offset"), 1, 1, 10**9)
    limit = core._int_arg(args.get("limit"), core.DEFAULT_READ_LINES, 1, core.MAX_READ_LINES)
    if path.stat().st_size > core.MAX_READ_BYTES:
        return core._error("too_large", f"The file is larger than {core.MAX_READ_BYTES} bytes.")
    data = path.read_bytes()
    if b"\x00" in data[:8192]:
        return core._error("binary_file", "A binary file cannot be read as text.")
    text = data.decode("utf-8", errors="replace")
    lines = text.splitlines(keepends=True)
    total_lines = len(lines)
    if offset > max(total_lines, 1):
        return {**core._error("offset_out_of_range", f"offset {offset} melewati akhir file ({total_lines} baris)."), "total_lines": total_lines}
    selected = lines[offset - 1 : offset - 1 + limit]
    chunk = "".join(selected)
    cut = len(chunk) > char_limit
    if cut:
        chunk = chunk[:char_limit]
        kept = chunk.splitlines(keepends=True)
        mid_line = not chunk.endswith(("\n", "\r"))
        end_line = offset - 1 + len(kept)
        next_offset: Optional[int] = end_line if mid_line else end_line + 1
    else:
        end_line = offset - 1 + len(selected)
        next_offset = end_line + 1 if end_line < total_lines else None
    result: dict[str, Any] = {
        "path": str(path),
        "content": core._numbered(chunk, offset) if paged else chunk,
        "truncated": cut or next_offset is not None,
        "total_chars": len(text),
        "total_lines": total_lines,
        "start_line": offset,
        "end_line": end_line,
    }
    if next_offset is not None:
        result["next_offset"] = next_offset
    core.untrusted.mark_if_downloaded(path)
    core.audit_event("read_file", "allowed", f"read {path.name}", {"bytes": len(data), "lines": [offset, end_line]})
    return core.untrusted.mark(result, f"file:{path}")


def _within(child: str, parent: str) -> bool:
    try:
        return os.path.commonpath([child, parent]) == parent
    except ValueError:  # beda drive
        return False


def _search_files(args: dict) -> dict:
    root = core.resolve_path(str(args.get("path") or ""), "read")
    query = args.get("query")
    name_glob = args.get("name")
    scope = args.get("in") or "both"
    if query is not None and not isinstance(query, str) or name_glob is not None and not isinstance(name_glob, str) or scope not in core.SEARCH_SCOPES:
        return core._error("invalid_arguments", f"query and name must be text; scope must be one of {', '.join(core.SEARCH_SCOPES)}.")
    query = (query or "").strip()
    name_glob = (name_glob or "").strip() or None
    if not query and not name_glob:
        return core._error("invalid_arguments", "Provide query or name.")
    if not root.is_dir():
        return core._error("not_a_directory", "The path is not a folder.")
    root_norm = core.audit.normalize(str(root))
    needle = query.lower()
    results: list[dict[str, Any]] = []
    scanned = skipped_large = skipped_secret = 0
    truncated = False

    def add(hit: dict[str, Any]) -> bool:
        nonlocal truncated
        if len(results) >= core.MAX_SEARCH_RESULTS:
            truncated = True
            return False
        results.append(hit)
        return True

    for dirpath, dirnames, filenames in os.walk(root):
        # Folder symlink/junction tidak diikuti sama sekali (junction Windows tidak terdeteksi islink dan bisa keluar dari folder izin atau berputar).
        dirnames[:] = sorted(name for name in dirnames if name not in core.SEARCH_SKIP_DIRS and not core.permissions_module.is_link_like(os.path.join(dirpath, name)))
        for filename in sorted(filenames):
            full = os.path.join(dirpath, filename)
            if os.path.islink(full) and not core._within(core.audit.normalize(full), root_norm):
                continue  # pintasan yang keluar dari folder izin tidak diikuti
            if not core.permissions_module.stays_inside(full, root):
                continue  # jalur sebenarnya di luar folder izin
            if name_glob and not fnmatch.fnmatch(filename.lower(), name_glob.lower()):
                continue
            if scope in ("both", "names") and (not query or needle in filename.lower()):
                if not add({"path": full, "match": "name"}):
                    break
            if query and scope in ("both", "content"):
                if core.permissions_module.is_secret_path(full):
                    skipped_secret += 1
                    continue
                try:
                    size = os.path.getsize(full)
                    if size > core.MAX_SEARCH_FILE_BYTES:
                        skipped_large += 1
                        continue
                    with open(full, "rb") as handle:
                        data = handle.read(core.MAX_SEARCH_FILE_BYTES + 1)
                except OSError:
                    continue
                if b"\x00" in data[:8192]:
                    continue
                scanned += 1
                for number, line in enumerate(data.decode("utf-8", errors="replace").splitlines(), 1):
                    if needle in line.lower() and not add({"path": full, "match": "content", "line": number, "text": line.strip()[:core.SEARCH_LINE_CHARS]}):
                        break
            if truncated:
                break
        if truncated:
            break
    for found in {hit["path"] for hit in results if hit["match"] == "content"}:
        core.untrusted.mark_if_downloaded(found)
    core.audit_event("search_files", "allowed", f"search {root.name}", {"results": len(results), "scanned": scanned, "query_chars": len(query), "scope": scope})
    return core.untrusted.mark(
        {"path": str(root), "results": results, "truncated": truncated, "scanned_files": scanned, "skipped_large": skipped_large, "skipped_secret_files": skipped_secret},
        f"search:{root}",
    )


def _prepare_write(args: dict) -> dict:
    path = core.resolve_path(str(args.get("path") or ""), "readwrite")
    content = args.get("content")
    if not isinstance(content, str):
        return core._error("invalid_arguments", "content must be text.")
    if len(content) > core.MAX_WRITE_CHARS:
        return core._error("too_large", f"The content is longer than {core.MAX_WRITE_CHARS} characters.")
    overwrite = bool(args.get("overwrite"))
    if path.exists() and not overwrite:
        return core._error("exists", "The file already exists; set overwrite=true to replace it.")
    if path.is_dir():
        return core._error("is_directory", "The path is a folder.")
    request = {"path": str(path), "content": content, "overwrite": overwrite}
    if path.exists() and core.permissions_module.is_secret_path(path):  # menimpa rahasia selalu minta izin; berkas baru ikut izin tulis biasa
        return core._secret_card("write_file", request, [str(path)])
    return core.request_approval("write_file", request, f"Write file {path} ({len(content)} characters)", core._preview(content))


# --- checkpoint sebelum berkas diubah (15.1-d) ------------------------------------------------------------------------

_SHELL_TOKEN = re.compile(r'"([^"]*)"|\'([^\']*)\'|(\S+)')


def shell_target_files(command: str, cwd: Path) -> list[Path]:
    """Berkas yang SUDAH ADA dan disebut dalam perintah shell (relatif terhadap ``cwd`` atau absolut) di dalam folder izin; dedupe.

    Hanya tebakan terbaik: perintah dapat mengubah berkas yang tidak disebutnya (jokernya, folder, hasil skrip), dan berkas baru yang dibuat shell
    tidak dicatat. Karena itu efek shell tidak dijanjikan dapat dibatalkan seluruhnya (label di UI rollback, 15.1-e)."""
    found: dict[str, Path] = {}
    for match in core._SHELL_TOKEN.finditer(command):
        token = (match.group(1) or match.group(2) or match.group(3) or "").strip().strip(";,|&()<>")
        if not token or token.startswith(("-", "~")) or "\x00" in token or len(token) > 500:
            continue
        candidate = Path(token) if os.path.isabs(token) else Path(cwd) / token
        try:
            if not candidate.is_file():
                continue
            resolved = core.resolve_path(str(candidate), "read")
        except (core.PermissionDenied, OSError, ValueError):
            continue
        found.setdefault(str(resolved), resolved)
    return list(found.values())


def _checkpoint(tool: str, paths: list[Path]) -> Optional[dict[str, Any]]:
    """Simpan kondisi berkas sebelum diubah. Gagal -> galat ``checkpoint_failed`` dan tindakan dibatalkan (berkas tidak berubah tanpa jaring pengaman)."""
    if not paths:
        return None
    context = core.run_context.current()
    label = "side chat" if (context.is_side_chat or context.side_chat_id) else None
    try:
        core.checkpoints.snapshot(
            paths, tool=tool, conversation_id=context.conversation_id, task_id=context.task_id,
            channel=context.channel, side_chat_id=context.side_chat_id, label=label,
        )
    except Exception as exc:  # noqa: BLE001 - disk penuh, izin, atau DB: semuanya berarti tidak aman melanjutkan
        core.audit_event(tool, "failed", "checkpoint failed", {"reason": type(exc).__name__})
        return core._error("checkpoint_failed", "A checkpoint could not be created, so the action was cancelled; the files were not changed.")
    return None


def _do_write(args: dict) -> dict:
    path = core.resolve_path(str(args.get("path") or ""), "readwrite")
    content = str(args.get("content") or "")
    if path.exists() and not args.get("overwrite"):
        return core._error("exists", "The file already exists.")
    if (blocked := core._checkpoint("write_file", [path])) is not None:
        return blocked
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w" if args.get("overwrite") else "x", encoding="utf-8", newline="") as handle:
        handle.write(content)
    core.audit_event("write_file", "executed", f"write {path.name}", {"chars": len(content)})
    result = {"ok": True, "path": str(path), "chars": len(content)}
    if (artifact := core._file_artifact(path)) is not None:
        result["__artifact__"] = artifact
    return result


# Kartu berkas punya aksi Open (asosiasi berkas OS): run_shell hanya menawarkan dokumen, data, gambar, audio, video, dan arsip. Skrip, pintasan, HTML/SVG (berisi skrip), basis data, kunci, dan log tidak.
_SHELL_ARTIFACT_EXTENSIONS = frozenset({
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "csv", "tsv", "txt", "md", "json", "xml", "yaml", "yml",
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "mp3", "wav", "m4a", "ogg", "mp4", "webm", "mov", "zip",
})
_SENSITIVE_NAME = re.compile(r"credential|secret|passw|token|private|\.env", re.IGNORECASE)
# Batas run_shell sengaja mandiri (keputusan pemilik, item 94): tidak ikut MAX_FILES_PER_MESSAGE; tiap kartu menyalin berkas ke penyimpanan.
MAX_SHELL_ARTIFACTS = 5
MAX_SHELL_ARTIFACT_TOTAL_BYTES = 50 * 1024 * 1024  # total semua kartu per panggilan run_shell (5 x 10 MB)


def _nofollow_opener(target: str, flags: int) -> int:
    """Opener ``open()`` dengan ``O_NOFOLLOW`` pada platform POSIX yang mendukungnya."""
    return os.open(target, flags | os.O_NOFOLLOW)


def _same_regular_file(opened: os.stat_result, path: Path) -> bool:
    """Verifikasi ``path`` dan hasil ``realpath``-nya merujuk ke berkas biasa yang sama dengan pegangan ``opened``."""
    link_stat = os.lstat(path)
    resolved_stat = os.stat(os.path.realpath(path))
    return (
        stat.S_ISREG(link_stat.st_mode)
        and stat.S_ISREG(resolved_stat.st_mode)
        and os.path.samestat(opened, link_stat)
        and os.path.samestat(opened, resolved_stat)
    )


def _file_artifact(path: Path, root: Optional[Path] = None) -> Optional[dict]:
    """Kartu berkas (7.8): salin berkas yang baru ditulis ke ai-generated/ supaya preview yang ada bisa membukanya. Gagal = tanpa kartu, bukan galat tool.

    ``root`` (run_shell, 25c.7): berkas harus berada di dalam ``root`` setelah symlink/junction diselesaikan, berekstensi aman, dan tidak bernama sensitif.
    Setelah ``open``, pegangan yang sudah terbuka diverifikasi ulang (``os.fstat`` + ``samestat`` + ``realpath`` di dalam ``root``; ``O_NOFOLLOW`` bila tersedia) untuk menutup TOCTOU.
    Ukuran dibatasi saat membaca (satu ``open``), bukan hanya lewat ``stat``. Kegagalan dicatat tanpa isi dan tanpa nama berkas."""
    extension = path.suffix.lstrip(".")
    if not re.fullmatch(r"[A-Za-z0-9]{1,16}", extension):
        return None
    if root is not None and (extension.lower() not in core._SHELL_ARTIFACT_EXTENSIONS or core._SENSITIVE_NAME.search(path.name)):
        return None
    limit = core.upload_limits.MAX_UPLOAD_FILE_BYTES
    try:
        before_stat: Optional[os.stat_result] = None
        if root is not None:
            if core.permissions_module.is_link_like(path) or not core.permissions_module.stays_inside(path, root):
                core.logger.warning("kartu berkas dilewati: berkas di luar folder kerja atau tautan")
                return None
            before_stat = os.lstat(path)
            if not core._same_regular_file(before_stat, path):
                core.logger.warning("kartu berkas dilewati: berkas bukan berkas biasa atau berubah sebelum dibuka")
                return None
        open_kwargs: dict[str, Any] = {"opener": core._nofollow_opener} if (root is not None and hasattr(os, "O_NOFOLLOW")) else {}
        with open(path, "rb", **open_kwargs) as handle:
            opened = os.fstat(handle.fileno())
            if not stat.S_ISREG(opened.st_mode):
                core.logger.warning("kartu berkas dilewati: pegangan bukan berkas biasa")
                return None
            if root is not None and (
                before_stat is None
                or not os.path.samestat(opened, before_stat)
                or core.permissions_module.is_link_like(path)
                or not core.permissions_module.stays_inside(path, root)
                or not core._same_regular_file(opened, path)
            ):
                core.logger.warning("kartu berkas dilewati: berkas berubah saat dibuka atau di luar folder kerja")
                return None
            data = handle.read(limit + 1)
        if len(data) > limit:
            core.logger.warning("kartu berkas dilewati: berkas lebih besar dari %d byte", limit)
            return None
        stored = core.storage_utils.upload_ai_generated_file(core.run_context.current().conversation_id, data, extension.lower())
    except Exception as exc:  # noqa: BLE001 - HTTPException 502 / OSError: berkas tetap tertulis, hanya kartunya yang tidak ada
        core.logger.warning("kartu berkas gagal dibuat: %s", type(exc).__name__)
        return None
    return {"type": "file", "name": path.name[:255], "size": len(data), "mime_type": mimetypes.guess_type(path.name)[0], "storage_path": stored}


# --- move_files: rencana pemindahan massal, satu kartu (Fase 16b) -----------------------------------------------------

MAX_MOVES = 500
MOVE_CHECKPOINT_MAX_BYTES = 256 * 1024 * 1024  # total sumber di atas ini: tanpa checkpoint (disalin ke blob), kartu menyebutnya


def _plan_moves(raw: Any) -> tuple[Optional[list[tuple[Path, Path]]], Optional[dict], list[str]]:
    """(rencana, galat, jalur di luar folder izin). Jalur terlarang/terlindungi = galat; di luar folder izin ditandai (kartu yang menyetujuinya)."""
    if not isinstance(raw, list) or not raw or len(raw) > core.MAX_MOVES:
        return None, core._error("invalid_arguments", f"moves must be a list of 1 to {core.MAX_MOVES} moves."), []
    plan: list[tuple[Path, Path]] = []
    outside: list[str] = []
    seen_dest: set[str] = set()
    for item in raw:
        if not isinstance(item, dict) or not isinstance(item.get("from"), str) or not isinstance(item.get("to"), str):
            return None, core._error("invalid_arguments", "Each move needs from and to (text)."), []
        resolved = []
        for key in ("from", "to"):
            try:
                resolved.append(core.resolve_path(item[key], "readwrite"))
            except core.OutsideFolder as exc:
                resolved.append(Path(exc.real))  # 21.6-2 (B-F4): ejaan asli, bukan path kanonik berhuruf kecil
                outside.append(exc.path)
        source, dest = resolved
        away = core.permissions_module.uncontacted  # komputer lain belum disetujui: diperiksa saat ``_do_move`` merencanakan ulang
        if not away(source) and not source.is_file():
            return None, core._error("source_missing", f"The source is not an existing file: {item['from']}"), []
        if not away(source) and core.permissions_module.is_link_like(source):
            return None, core._error("invalid_arguments", f"Symlinks and junctions are not moved: {item['from']}"), []
        if not away(dest) and dest.exists():
            return None, core._error("exists", f"The destination already exists and is not replaced: {item['to']}"), []
        if str(dest).lower() in seen_dest:
            return None, core._error("duplicate_destination", f"Two files go to the same destination: {item['to']}"), []
        if dest == source:
            return None, core._error("invalid_arguments", f"Source and destination are the same: {item['from']}"), []
        seen_dest.add(str(dest).lower())
        plan.append((source, dest))
    return plan, None, sorted(set(outside))


def _prepare_move(args: dict) -> dict:
    plan, error, outside = core._plan_moves(args.get("moves"))
    if error or plan is None:
        return error or core._error("invalid_arguments", "The plan is not valid.")
    away = core.permissions_module.uncontacted
    remote = any(away(path) for pair in plan for path in pair)
    total = sum(source.stat().st_size for source, _ in plan if not away(source))
    listed = len(plan) if outside else 40  # ke luar folder: semua pemindahan harus terbaca di kartu
    lines = [f"{source} -> {dest}" for source, dest in plan[:listed]]
    if len(plan) > listed:
        lines.append(f"... and {len(plan) - listed} more")
    notes = []
    if outside:
        notes.append(f"{len(outside)} path(s) are outside your allowed folders (approving this card allows ONLY this move).")
    if remote:
        notes.append("Some files are on another computer on the network: Works looks at them only after you approve.")
    notes.append("Each file is copied first so it can be restored by a rollback." if total <= core.MOVE_CHECKPOINT_MAX_BYTES else f"Total {total // (1024 * 1024)} MB: NO copy for rollback (too large).")
    summary = f"Move {len(plan)} file(s)" + (" (some outside your allowed folders)" if outside else "") + (" on another computer on the network" if remote else "")
    clean = {"moves": [{"from": str(source), "to": str(dest)} for source, dest in plan]}  # kartu memakai jalur kanonik yang sudah diperiksa
    return core._too_many_outside("move_files", clean) or core.request_approval("move_files", clean, summary, "\n".join(notes) + "\n\n" + "\n".join(lines))


def _do_move(args: dict) -> dict:
    """Eksekusi rencana yang sudah disetujui: periksa ulang terhadap keadaan SEKARANG; jalur luar folder diizinkan hanya untuk rencana ini."""
    raw = args.get("moves")
    paths = [item.get(key) for item in (raw if isinstance(raw, list) else []) if isinstance(item, dict) for key in ("from", "to")]
    with core.permissions_module.grant_once([p for p in paths if isinstance(p, str)]):
        plan, error, _ = core._plan_moves(raw)
    if error or plan is None:
        core.audit_event("move_files", "failed", (error or {}).get("error", "invalid"))
        return error or core._error("invalid_arguments", "The plan is not valid.")
    total = sum(source.stat().st_size for source, _ in plan)
    if total <= core.MOVE_CHECKPOINT_MAX_BYTES and (blocked := core._checkpoint("move_files", [path for pair in plan for path in pair])) is not None:
        return blocked
    done, failed = 0, []
    for source, dest in plan:
        try:
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(source), str(dest))
            done += 1
        except OSError as exc:
            failed.append({"from": str(source), "error": type(exc).__name__})
    core.audit_event("move_files", "executed" if not failed else "failed", f"move {done}/{len(plan)} file", {"moved": done, "failed": len(failed)})
    return {"ok": not failed, "moved": done, "failed": failed[:20], "total": len(plan)}


# --- berkas sementara buatan agen (14b 10.6, 21.7) ---------------------------------------------------------------------

TEMP_NAME_RE = re.compile(r"^(tmp|temp|scratch|debug)[-_.]|[-_.](tmp|temp|scratch)(\.|$)|\.(tmp|temp|bak|swp|orig)$|~$", re.IGNORECASE)
TEMP_DIRS = frozenset({"scratch", ".works-scratch", "tmp", "temp", ".tmp"})
CLEANUP_MAX = 50


def is_temp_name(path: Path) -> bool:
    """Heuristik nama/lokasi: pola nama sementara, atau folder induk langsung bernama scratch/tmp/temp."""
    return bool(core.TEMP_NAME_RE.search(path.name)) or path.parent.name.lower() in core.TEMP_DIRS


def temp_candidates() -> list[Path]:
    """Berkas sementara yang DIBUAT tugas ini: baris checkpoint ``existed`` = 0 pada ``task_id`` berjalan (berkas yang sudah ada sebelum tugas tidak pernah tercatat begitu),
    masih ada, cocok heuristik, di dalam folder izin tulis, dan belum pernah dibersihkan. Tanpa ``task_id`` = kosong."""
    context = core.run_context.current()
    if not context.task_id:
        return []
    cleaned = {row["path"] for row in core.db.rows("SELECT path FROM checkpoints WHERE task_id = ? AND tool = 'cleanup_temp_files'", (context.task_id,))}
    found: list[Path] = []
    for row in core.db.rows("SELECT DISTINCT path FROM checkpoints WHERE task_id = ? AND existed = 0 ORDER BY path", (context.task_id,)):
        path = Path(row["path"])
        if row["path"] in cleaned or not core.is_temp_name(path) or not path.is_file():
            continue
        if core.permissions_module.is_link_like(path) or core.permissions_module.is_protected(path) or not core.permissions_module.inside_allowed(str(path), "readwrite", context.conversation_id):
            continue
        found.append(path)
    return found[:core.CLEANUP_MAX]


def _prepare_cleanup() -> dict:
    paths = core.temp_candidates()
    if not paths:
        return {"ok": True, "found": 0, "message": "No temporary files made in this task need removing."}
    lines = "\n".join(str(path) for path in paths)
    preview = "Each file is copied first, so Roll back can restore it.\n\n" + lines
    return core.request_approval("cleanup_temp_files", {"paths": [str(path) for path in paths]}, f"Delete {len(paths)} temporary file(s) made in this task", preview)


def _do_cleanup(args: dict) -> dict:
    """Setelah disetujui: hanya jalur yang masih kandidat tugas ini (diperiksa ulang), checkpoint dulu, baru hapus."""
    asked = args.get("paths")
    wanted = {str(item) for item in asked} if isinstance(asked, list) else set()
    paths = [path for path in core.temp_candidates() if str(path) in wanted]
    if not paths:
        return core._error("nothing_to_delete", "None of those files are temporary files of this task any more; nothing was deleted.")
    if (blocked := core._checkpoint("cleanup_temp_files", paths)) is not None:
        return blocked
    deleted, failed = 0, []
    for path in paths:
        try:
            path.unlink()
            deleted += 1
        except OSError as exc:
            failed.append({"path": str(path), "error": type(exc).__name__})
    core.audit_event("cleanup_temp_files", "executed" if not failed else "failed", f"delete {deleted}/{len(paths)} temp file", {"deleted": deleted, "failed": len(failed)})
    return {"ok": not failed, "deleted": deleted, "failed": failed[:20], "restorable": "Roll back restores the deleted files."}


# --- edit / apply_patch (15.1-c) -------------------------------------------------------------------------------------

_QUOTE_FOLD = {
    "\u2018": "'", "\u2019": "'", "\u201a": "'", "\u201b": "'", "\u2032": "'",
    "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u201f": '"', "\u2033": '"',
    "\u2013": "-", "\u2014": "-", "\u2212": "-",
}


def _is_blank(char: str) -> bool:
    return char in " \t\f\v" or unicodedata.category(char) == "Zs"


def _normalize_with_spans(text: str) -> tuple[str, list[int], list[int]]:
    """Bentuk ternormalisasi untuk pencocokan + rentang asli tiap karakter: Unicode NFC, kutip/garis lengkung -> lurus, akhir baris -> ``\\n``,
    deretan spasi/tab/spasi Unicode -> satu spasi, dan spasi di ujung baris dibuang."""
    out: list[str] = []
    starts: list[int] = []
    ends: list[int] = []
    blank_start: Optional[int] = None
    blank_end = 0
    index, length = 0, len(text)
    while index < length:
        char = text[index]
        if char in "\r\n":
            stop = index + 1
            if char == "\r" and stop < length and text[stop] == "\n":
                stop += 1
            blank_start = None  # spasi di ujung baris tidak dihitung
            out.append("\n")
            starts.append(index)
            ends.append(stop)
            index = stop
            continue
        stop = index + 1
        while stop < length and unicodedata.combining(text[stop]):
            stop += 1
        if stop == index + 1 and core._is_blank(char):
            if blank_start is None:
                blank_start = index
            blank_end = stop
            index = stop
            continue
        if blank_start is not None:
            out.append(" ")
            starts.append(blank_start)
            ends.append(blank_end)
            blank_start = None
        for folded in unicodedata.normalize("NFC", text[index:stop]):
            out.append(core._QUOTE_FOLD.get(folded, folded))
            starts.append(index)
            ends.append(stop)
        index = stop
    return "".join(out), starts, ends


def _exact_spans(text: str, needle: str) -> list[tuple[int, int]]:
    spans, position = [], text.find(needle)
    while position != -1:
        spans.append((position, position + len(needle)))
        position = text.find(needle, position + len(needle))
    return spans


def _normalized_spans(text: str, needle: str) -> list[tuple[int, int]]:
    wanted = core._normalize_with_spans(needle)[0]
    if not wanted.strip():
        return []
    folded, starts, ends = core._normalize_with_spans(text)
    spans, position = [], folded.find(wanted)
    while position != -1:
        spans.append((starts[position], ends[position + len(wanted) - 1]))
        position = folded.find(wanted, position + len(wanted))
    return spans


def _replace_text(text: str, old: str, new: str, replace_all: bool) -> dict[str, Any]:
    """Ganti ``old`` di ``text``: cocok persis dulu, lalu lewat normalisasi. Galat: ``not_found`` / ``not_unique`` (dengan ``matches``)."""
    spans = core._exact_spans(text, old) or core._normalized_spans(text, old)
    if not spans:
        return core._error("not_found", "old_text was not found in the file. Read the file again (read_file) and copy the text exactly.")
    if len(spans) > 1 and not replace_all:
        return {**core._error("not_unique", f"old_text appears {len(spans)} times; add context to make it unique or use replace_all=true."), "matches": len(spans)}
    crlf = text.count("\r\n") * 2 > text.count("\n")
    replacement = new.replace("\r\n", "\n").replace("\r", "\n")
    if crlf:
        replacement = replacement.replace("\n", "\r\n")
    for start, end in reversed(spans):
        text = text[:start] + replacement + text[end:]
    return {"text": text, "replacements": len(spans)}


def _plan_changes(changes: Any) -> tuple[Optional[dict[Path, dict[str, Any]]], Optional[dict[str, Any]], list[dict[str, Any]]]:
    """Hitung isi baru semua berkas TANPA menulis. Mengembalikan (rencana per file, galat, perubahan dengan path kanonik).

    Perubahan pada file yang sama diterapkan berurutan; galat satu perubahan membatalkan seluruhnya (``change`` = nomornya)."""
    if not isinstance(changes, list) or not changes:
        return None, core._error("invalid_arguments", "changes must be a non-empty list of changes."), []
    plan: dict[Path, dict[str, Any]] = {}
    normalized: list[dict[str, Any]] = []
    total_chars = 0
    for number, change in enumerate(changes, start=1):
        fields = [change.get(key) if isinstance(change, dict) else None for key in ("path", "old_text", "new_text")]
        if not all(isinstance(value, str) for value in fields) or not fields[1]:
            return None, {**core._error("invalid_arguments", "Each change needs a path, a non-empty old_text, and new_text as text."), "change": number}, []
        total_chars += len(fields[1]) + len(fields[2])
        if total_chars > core.MAX_WRITE_CHARS:
            return None, {**core._error("too_large", f"The change text is longer than {core.MAX_WRITE_CHARS} characters."), "change": number}, []
        path = core.resolve_path(fields[0], "readwrite")
        if path not in plan:
            if not path.is_file():
                return None, {**core._error("not_a_file", "The path is not an existing file."), "change": number, "path": str(path)}, []
            if path.stat().st_size > core.MAX_READ_BYTES:
                return None, {**core._error("too_large", f"The file is larger than {core.MAX_READ_BYTES} bytes."), "change": number, "path": str(path)}, []
            data = path.read_bytes()
            if b"\x00" in data[:8192]:
                return None, {**core._error("binary_file", "A binary file cannot be edited as text."), "change": number, "path": str(path)}, []
            try:
                text = data.decode("utf-8")
            except UnicodeDecodeError:
                return None, {**core._error("not_utf8", "The file is not UTF-8, so it was not edited (to avoid damaging it)."), "change": number, "path": str(path)}, []
            plan[path] = {"before": text, "after": text, "replacements": 0}
        outcome = core._replace_text(plan[path]["after"], fields[1], fields[2], bool(change.get("replace_all")))
        if "error" in outcome:
            return None, {**outcome, "change": number, "path": str(path)}, []
        plan[path]["after"] = outcome["text"]
        plan[path]["replacements"] += outcome["replacements"]
        normalized.append({"path": str(path), "old_text": fields[1], "new_text": fields[2], "replace_all": bool(change.get("replace_all"))})
    if all(item["after"] == item["before"] for item in plan.values()):
        return None, core._error("no_change", "The change does not alter the file."), []
    return plan, None, normalized


def _display_path(path: Path) -> str:
    """Nama untuk diff: relatif terhadap folder izin yang memuatnya (garis miring biasa), selain itu nama file."""
    canonical = core.audit.normalize(str(path))
    for folder in core.audit.list_folders():
        if core._within(canonical, folder["path"]):
            return os.path.relpath(canonical, folder["path"]).replace(os.sep, "/")
    return path.name


def _unified_diff(plan: dict[Path, dict[str, Any]]) -> str:
    """Unified diff semua file yang berubah (difflib); dipotong di MAX_READ_CHARS."""
    lines: list[str] = []
    for path, item in plan.items():
        if item["after"] == item["before"]:
            continue
        name = core._display_path(path)
        for line in difflib.unified_diff(item["before"].splitlines(keepends=True), item["after"].splitlines(keepends=True), fromfile=f"a/{name}", tofile=f"b/{name}", n=3):
            lines.append(line if line.endswith("\n") else line + "\n")
    diff = "".join(lines)
    return diff if len(diff) <= core.MAX_READ_CHARS else diff[:core.MAX_READ_CHARS] + "\n… (diff dipotong)\n"


def _prepare_changes(tool: str, approval_args: dict[str, Any], changes: Any) -> dict:
    plan, error, normalized = core._plan_changes(changes)
    if error or plan is None:
        return error or core._error("invalid_arguments", "The change is not valid.")
    diff = core._unified_diff(plan)
    names = ", ".join(core._display_path(path) for path in plan)
    stored = {"path": normalized[0]["path"], **{k: normalized[0][k] for k in ("old_text", "new_text", "replace_all")}} if tool == "edit" else {"changes": normalized}
    return core.request_approval(tool, stored, f"Change {len(plan)} file(s): {names}", core._preview(diff), diff=diff)


def _prepare_edit(args: dict) -> dict:
    change = {key: args.get(key) for key in ("path", "old_text", "new_text", "replace_all")}
    return core._prepare_changes("edit", args, [change])


def _prepare_patch(args: dict) -> dict:
    return core._prepare_changes("apply_patch", args, args.get("changes"))


def _do_changes(tool: str, args: dict) -> dict:
    """Eksekusi setelah disetujui: hitung ulang dari argumen terhadap isi file SEKARANG (diff di kartu hanya tampilan), lalu tulis semua file."""
    changes = [args] if tool == "edit" else args.get("changes")
    plan, error, _ = core._plan_changes(changes)  # izin jalur diperiksa ulang di sini (PermissionDenied ditangani run_approval)
    if error or plan is None:
        core.audit_event(tool, "failed", (error or {}).get("error", "invalid"))
        return error or core._error("invalid_arguments", "The change is not valid.")
    if (blocked := core._checkpoint(tool, [path for path, item in plan.items() if item["after"] != item["before"]])) is not None:
        return blocked
    temporary: list[tuple[Path, Path]] = []
    try:
        for path, item in plan.items():
            if item["after"] == item["before"]:
                continue
            scratch = path.with_name(path.name + ".works-tmp")
            scratch.write_bytes(item["after"].encode("utf-8"))
            temporary.append((scratch, path))
        for scratch, path in temporary:
            os.replace(scratch, path)
    except OSError as exc:
        for scratch, _path in temporary:
            try:
                scratch.unlink()
            except OSError:
                pass
        core.audit_event(tool, "failed", type(exc).__name__)
        return core._error("execution_failed", f"Could not write the file: {type(exc).__name__}")
    replacements = sum(item["replacements"] for item in plan.values())
    core.audit_event(tool, "executed", f"{tool} {len(plan)} file", {"files": len(plan), "replacements": replacements})
    return {"ok": True, "files": len(plan), "replacements": replacements, "paths": [str(path) for path in plan]}
