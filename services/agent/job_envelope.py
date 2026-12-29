"""Jadwal dengan izin di depan ("amplop izin", Fase 18.5b, docs/design/mode-pengerjaan.md bagian 9).

Pemilik menyetujui SEKALI, di depan, sebuah amplop untuk satu job: folder yang boleh dibaca dan ditulis, tool yang boleh dipakai, pola perintah shell, dan batas aksi per run.
Di dalam amplop job berjalan TANPA kartu di tengah proses; di luarnya run berhenti di ``needs_approval`` seperti biasa. Aturannya:

* Persetujuan terikat pada ISI job (instruksi, jadwal, mode, amplop) lewat hash; mengubah salah satunya (atau mengubah baris di DB langsung) membuat amplop tidak aktif sampai disetujui ulang.
* Hanya dibuat dan disetujui dari desktop (rute penulisan jadwal tidak ada di daftar putih remote); agent, webhook, dan Telegram tidak bisa membawa amplop.
* Tidak ada "seluruh drive", tidak ada shell bebas: folder harus spesifik, perintah shell harus cocok pola yang disetujui di SETIAP segmen, tanpa pengalihan, substitusi, atau jaringan keluar.
* Blocklist keras, aturan tolak pengguna, jalur terlarang dan terlindungi, ``secrets``, hook yang meminta kartu, dan tool yang tidak boleh otomatis (MCP, kirim pesan, vault, jadwal, skill/tool baru, kode, agent coding) mengalahkan amplop.
* Perubahan berkas wajib punya checkpoint siap; batas ``max_actions`` per run; tiap aksi dicatat di audit (``source: envelope``).
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

import approval_policy
import folder_gate
import permissions
import tool_registry
from store import audit, checkpoints, db
from store import jobs as job_store

logger = logging.getLogger(__name__)

ENVELOPE_TOOLS = tool_registry.marked("envelope")
WRITE_TOOLS = frozenset(tool_registry.marked("file_write"))
MAX_FOLDERS = 20
MAX_PATTERNS = 20
MAX_PATTERN_CHARS = 200
DEFAULT_MAX_ACTIONS = 200
# Awalan ``envelope_hash`` untuk persetujuan sesudah gerbang folder dengan SEMUA folder masih diizinkan: hanya itu yang disaring saat run.
# Tanpa awalan = persetujuan lama (atau memuat folder lama yang tidak berubah): tetap memakai folder luarnya.
GATED = "g:"
MAX_ACTIONS_LIMIT = 1000

# Jaringan keluar atau cara menyelundupkan perintah: tidak pernah lewat amplop walau pola cocok.
_NETWORK = re.compile(
    r"(?i)(?<![\w-])(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|invoke-expression|iex|scp|ssh|sftp|ftp|telnet|nc|ncat|"
    r"git\s+(push|pull|fetch|clone|remote)|pip3?\s+install|npm\s+(install|i|publish)|npx|winget|choco|start-bitstransfer|"
    r"powershell|pwsh|cmd|wsl|bash|sh|python3?|py|node|start-process|invoke-command)(?![\w-])"
)
_FORBIDDEN_SYNTAX = re.compile(r"[<>`^]|\$\(|\$\{|%[A-Za-z_]+%|\$[A-Za-z_]")  # 21.6-2 (B-F7): termasuk $HOME, $env:X, $x


class EnvelopeError(ValueError):
    pass


# --- bentuk dan validasi ------------------------------------------------------------------------------------------


def _folder(value: Any, label: str) -> str:
    if not isinstance(value, str) or not value.strip() or "\x00" in value:
        raise EnvelopeError(f"{label}: each folder must be a path.")
    canonical = audit.normalize(value)
    if not audit.is_network(canonical) and not os.path.isdir(canonical):  # komputer lain tidak dihubungi saat memeriksa amplop
        raise EnvelopeError(f"{label}: {value} is not an existing folder.")
    if Path(canonical).parent == Path(canonical):
        raise EnvelopeError(f"{label}: a whole drive cannot be approved; choose a specific folder.")
    if permissions.forbidden_reason(canonical):
        raise EnvelopeError(f"{label}: {value} is protected (system, programs, Works data, keys or browser profiles).")
    if permissions.is_protected(canonical):
        raise EnvelopeError(f"{label}: {value} is protected.")
    return canonical


def validate(raw: Any) -> dict[str, Any]:
    """Amplop bersih (bisa disimpan sebagai JSON) atau ``EnvelopeError``."""
    if not isinstance(raw, dict):
        raise EnvelopeError("The envelope must be an object.")
    unknown = set(raw) - {"read_folders", "write_folders", "tools", "shell_patterns", "max_actions"}
    if unknown:
        raise EnvelopeError(f"Unknown envelope fields: {', '.join(sorted(unknown))}")
    reads = raw.get("read_folders") or []
    writes = raw.get("write_folders") or []
    if not isinstance(reads, list) or not isinstance(writes, list) or len(reads) > MAX_FOLDERS or len(writes) > MAX_FOLDERS:
        raise EnvelopeError(f"read_folders and write_folders must be lists of at most {MAX_FOLDERS} folders.")
    read_folders = sorted({_folder(item, "read_folders") for item in reads})
    write_folders = sorted({_folder(item, "write_folders") for item in writes})
    tools = raw.get("tools") or []
    if not isinstance(tools, list) or not tools or not all(isinstance(item, str) and item in ENVELOPE_TOOLS for item in tools):
        raise EnvelopeError(f"tools must be a non-empty list from: {', '.join(ENVELOPE_TOOLS)}.")
    tools = sorted(set(tools))
    if not (read_folders or write_folders):
        raise EnvelopeError("Choose at least one folder.")
    if any(item in WRITE_TOOLS or item == "run_shell" for item in tools) and not write_folders:
        raise EnvelopeError("Tools that change files or run commands need at least one write folder.")
    patterns = raw.get("shell_patterns") or []
    if not isinstance(patterns, list) or len(patterns) > MAX_PATTERNS:
        raise EnvelopeError(f"shell_patterns must be a list of at most {MAX_PATTERNS} regular expressions.")
    for pattern in patterns:
        if not isinstance(pattern, str) or not pattern.strip() or len(pattern) > MAX_PATTERN_CHARS:
            raise EnvelopeError(f"Each shell pattern must be 1-{MAX_PATTERN_CHARS} characters.")
        try:
            re.compile(pattern)
        except re.error:
            raise EnvelopeError(f"Invalid shell pattern: {pattern}") from None
    if "run_shell" in tools and not patterns:
        raise EnvelopeError("run_shell needs at least one shell pattern (no free shell).")
    max_actions = raw.get("max_actions", DEFAULT_MAX_ACTIONS)
    if isinstance(max_actions, bool) or not isinstance(max_actions, int) or not 1 <= max_actions <= MAX_ACTIONS_LIMIT:
        raise EnvelopeError(f"max_actions must be an integer from 1 to {MAX_ACTIONS_LIMIT}.")
    return {"read_folders": read_folders, "write_folders": write_folders, "tools": tools, "shell_patterns": [item.strip() for item in patterns], "max_actions": max_actions}


_FOLDER_KEYS = (("read_folders", "read"), ("write_folders", "readwrite"))


def _require_allowed(envelope: dict[str, Any], saved: Optional[dict[str, Any]]) -> None:
    """Folder baru atau yang diperlebar harus di dalam folder izin; folder lama yang tidak berubah dibiarkan."""
    old_write = set((saved or {}).get("write_folders") or [])
    old_read = old_write | set((saved or {}).get("read_folders") or [])
    for key, access, old in (("read_folders", "read", old_read), ("write_folders", "readwrite", old_write)):
        for folder in envelope[key]:
            if folder not in old and not folder_gate.covered(folder, access):
                raise EnvelopeError(f"{folder} is not one of your allowed folders with that access. Add it in Settings first.")


def content_hash(job: dict[str, Any], envelope: dict[str, Any]) -> str:
    """Hash isi job yang disetujui: instruksi, jadwal, mode, dan amplop."""
    payload = {"i": job.get("instruction"), "k": job.get("schedule_kind"), "s": job.get("schedule_spec"), "m": job.get("mode"), "e": envelope}
    return hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def summary(envelope: dict[str, Any]) -> str:
    """Ringkasan bahasa biasa untuk layar persetujuan."""
    parts = []
    if envelope["read_folders"]:
        parts.append("read " + ", ".join(envelope["read_folders"]))
    if envelope["write_folders"]:
        parts.append("change files only inside " + ", ".join(envelope["write_folders"]))
    parts.append("use " + ", ".join(envelope["tools"]))
    if envelope["shell_patterns"]:
        parts.append("run only commands matching " + " | ".join(envelope["shell_patterns"]))
    return (
        "This job may " + "; ".join(parts) + f", at most {envelope['max_actions']} actions per run. "
        "It cannot delete outside these rules, use the network, touch system or program folders, Works data, keys, or browser profiles, or use secrets. "
        "Anything else stops the run and asks you."
    )


# --- penyimpanan --------------------------------------------------------------------------------------------------


def _row(job_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT id, instruction, schedule_kind, schedule_spec, mode, envelope, envelope_hash, envelope_approved_at FROM scheduled_jobs WHERE id = ?", (job_id,))


def _decode_job(row: dict[str, Any]) -> dict[str, Any]:
    job = dict(row)
    job["schedule_spec"] = json.loads(job["schedule_spec"]) if isinstance(job.get("schedule_spec"), str) else job.get("schedule_spec")
    job["envelope"] = json.loads(job["envelope"]) if isinstance(job.get("envelope"), str) and job["envelope"] else None
    return job


def status(job_id: str) -> Optional[dict[str, Any]]:
    """``{envelope, hash, approved, approved_at, summary}`` untuk layar persetujuan; None bila job tidak ada."""
    row = _row(job_id)
    if row is None:
        return None
    job = _decode_job(row)
    envelope = job["envelope"]
    if envelope is None:
        return {"envelope": None, "hash": None, "approved": False, "approved_at": None, "summary": None}
    current = content_hash(job, envelope)
    approved = (job.get("envelope_hash") or "").removeprefix(GATED) == current and bool(job.get("envelope_approved_at"))
    return {"envelope": envelope, "hash": current, "approved": approved, "approved_at": job.get("envelope_approved_at") if approved else None, "summary": summary(envelope)}


def set_envelope(job_id: str, raw: Any) -> Optional[dict[str, Any]]:
    """Simpan amplop (BELUM disetujui; persetujuan lama otomatis tidak berlaku karena hash berubah)."""
    row = _row(job_id)
    if row is None:
        return None
    envelope = validate(raw)
    _require_allowed(envelope, status(job_id)["envelope"])
    db.execute("UPDATE scheduled_jobs SET envelope = ?, envelope_hash = NULL, envelope_approved_at = NULL WHERE id = ?", (json.dumps(envelope, ensure_ascii=False), job_id))
    audit.record("job_envelope", "admin", "asked", summary="amplop izin jadwal disimpan, menunggu persetujuan", detail={"job_id": job_id, "hash": status(job_id)["hash"]}, actor="user")
    return status(job_id)


def approve(job_id: str, expected_hash: str) -> Optional[dict[str, Any]]:
    """Setujui amplop. ``expected_hash`` = hash yang DILIHAT pemilik di layar; berbeda (job berubah sejak itu) = ditolak."""
    current = status(job_id)
    if current is None:
        return None
    if current["envelope"] is None:
        raise EnvelopeError("This job has no envelope.")
    if not isinstance(expected_hash, str) or expected_hash != current["hash"]:
        raise EnvelopeError("The job changed since you reviewed it. Review it again.")
    from store import db as store_db

    envelope = current["envelope"]
    covered = all(folder_gate.covered(folder, access) for key, access in _FOLDER_KEYS for folder in envelope[key])
    stored = (GATED if covered else "") + current["hash"]
    store_db.execute("UPDATE scheduled_jobs SET envelope_hash = ?, envelope_approved_at = ? WHERE id = ?", (stored, store_db.now_iso(), job_id))
    audit.record("job_envelope", "admin", "approved", summary="amplop izin jadwal disetujui pemilik", detail={"job_id": job_id, "hash": current["hash"]}, actor="user")
    return status(job_id)


def clear(job_id: str) -> bool:
    if _row(job_id) is None:
        return False
    db.execute("UPDATE scheduled_jobs SET envelope = NULL, envelope_hash = NULL, envelope_approved_at = NULL WHERE id = ?", (job_id,))
    audit.record("job_envelope", "admin", "denied", summary="amplop izin jadwal dihapus", detail={"job_id": job_id}, actor="user")
    return True


# --- folder yang dicabut ------------------------------------------------------------------------------------------


def revoke(folder: str) -> None:
    """Folder izin dicabut atau dipersempit: buang dari SEMUA amplop (lama maupun baru), minta persetujuan ulang, dan beri tahu pemilik."""
    removed = audit.normalize(folder)
    for row in db.rows("SELECT id, name, envelope, team_id, bot_id FROM scheduled_jobs WHERE envelope IS NOT NULL"):
        envelope = json.loads(row["envelope"])
        dropped = []
        for key, access in _FOLDER_KEYS:
            keep = []
            for item in envelope.get(key) or []:
                item = audit.stored(item)
                overlaps = permissions._is_within(item, removed) or permissions._is_within(removed, item)
                (dropped if overlaps and not folder_gate.covered(item, access) else keep).append(item)
            envelope[key] = keep
        if not dropped:
            continue
        db.execute("UPDATE scheduled_jobs SET envelope = ?, envelope_hash = NULL, envelope_approved_at = NULL WHERE id = ?", (json.dumps(envelope, ensure_ascii=False), row["id"]))
        audit.record("job_envelope", "admin", "denied", summary="folder dicabut dibuang dari amplop jadwal", detail={"job_id": row["id"], "folders": dropped}, actor="system")
        body = f"Removed from this schedule because access was taken away: {', '.join(dict.fromkeys(dropped))}. Review and approve the schedule again."
        for channel in ("history", "desktop"):
            job_store.add_notification(channel, "needs_approval", f"{row['name']}: needs approval again", body, row["id"], team_id=row["team_id"], bot_id=row["bot_id"])


# --- usulan penambahan dari Inbox (8.4b) --------------------------------------------------------------------------

_READ_TOOLS = frozenset(tool_registry.marked("envelope_read"))
_FOLDER_TARGET_TOOLS = frozenset(tool_registry.marked("envelope_folder"))  # sasarannya folder itu sendiri; tool lain: folder yang memuat berkas


def _grant_folder(tool: str, target: str) -> Optional[str]:
    """Folder TEPAT yang dicakup satu izin berkas: folder sasaran (list_dir/search_files) atau folder yang memuat berkas. Tidak pernah folder induknya."""
    if not isinstance(target, str) or not target.strip() or "\x00" in target or not os.path.isabs(target):
        return None
    if ".." in re.split(r"[\\/]", target):
        return None  # tidak menebak ke mana ".." mengarah
    canonical = audit.normalize(target)
    if permissions.is_protected(canonical) or permissions.forbidden_reason(canonical):
        return None
    if tool in _FOLDER_TARGET_TOOLS or (not audit.is_network(canonical) and os.path.isdir(canonical)):
        return canonical
    return str(Path(canonical).parent)


def _grant_patterns(command: str, folders: tuple[str, ...]) -> Optional[list[str]]:
    """Satu pola ``^<perintah ter-escape>$`` per segmen (teks segmen = token digabung spasi, persis yang dinilai ``_shell_ok``), atau None bila perintah tidak mungkin lolos amplop."""
    if not isinstance(command, str) or not command.strip() or _FORBIDDEN_SYNTAX.search(command) or _NETWORK.search(command):
        return None
    segments = approval_policy._segments(command)
    if not segments:
        return None
    patterns = []
    for tokens in segments:
        for token in tokens[1:]:
            if token.startswith("-"):
                continue
            if ".." in re.split(r"[\\/]", token):
                return None
            if _PATHLIKE.match(token) and not _within(audit.normalize(token), folders):
                return None  # jalur di luar folder amplop: pola saja tidak membuatnya lolos, dan folder tidak dilebarkan otomatis
        pattern = "^" + re.escape(" ".join(tokens)) + "$"
        if len(pattern) > MAX_PATTERN_CHARS:
            return None
        patterns.append(pattern)
    return patterns


def propose_grant(job_id: str, tool: str, target: str, command: str = "") -> Optional[dict[str, Any]]:
    """Usulan "Add to job permissions" untuk satu permintaan izin job (8.4b), atau None bila tidak bisa dijamin aman.

    Hanya menambah yang sempit: untuk tool berkas folder sasaran (atau yang memuat berkasnya), untuk shell pola persis per segmen
    (shell butuh folder tulis yang SUDAH ada di amplop). Amplop yang ada harus sudah disetujui (draf tak dikirim ikut disetujui). Hasil:
    ``{base_hash, envelope, adds, summary}``; ``base_hash`` = hash amplop saat ini (None bila job belum punya) supaya klien menolak bila berubah."""
    try:
        if tool not in ENVELOPE_TOOLS:
            return None
        current = status(job_id)
        if current is None:
            return None
        saved = current["envelope"]
        if saved is not None and not current["approved"]:
            return None
        merged = {"read_folders": [], "write_folders": [], "tools": [], "shell_patterns": [], "max_actions": DEFAULT_MAX_ACTIONS}
        if saved is not None:
            merged = {**merged, **{key: list(value) if isinstance(value, list) else value for key, value in saved.items()}}
        adds: dict[str, list[str]] = {"tools": [], "read_folders": [], "write_folders": [], "shell_patterns": []}
        if tool == "run_shell":
            patterns = _grant_patterns(command, tuple(merged["write_folders"]) + tuple(merged["read_folders"])) if merged["write_folders"] else None
            if not patterns:
                return None
            adds["shell_patterns"] = [item for item in patterns if item not in merged["shell_patterns"]]
        else:
            folder = _grant_folder(tool, target)
            if folder is None:
                return None
            if tool in _READ_TOOLS:
                if not _within(folder, tuple(merged["read_folders"]) + tuple(merged["write_folders"])):
                    adds["read_folders"] = [folder]
            elif not _within(folder, tuple(merged["write_folders"])):
                adds["write_folders"] = [folder]
        if tool not in merged["tools"]:
            adds["tools"] = [tool]
        for key, values in adds.items():
            merged[key] = list(merged[key]) + values
        envelope = validate(merged)
        _require_allowed(envelope, saved)
    except (EnvelopeError, OSError, ValueError):
        return None
    if not any(adds.values()):
        return None  # sudah tercakup amplop: tidak ada yang perlu ditambahkan
    parts = [f"{label} {', '.join(adds[key])}" for key, label in (("tools", "tool"), ("read_folders", "read folder"), ("write_folders", "write folder"), ("shell_patterns", "command")) if adds[key]]
    return {"base_hash": current["hash"] if saved is not None else None, "envelope": envelope, "adds": adds, "summary": "; ".join(parts)}


# --- amplop saat run ----------------------------------------------------------------------------------------------


@dataclass
class RunEnvelope:
    job_id: str
    read_folders: tuple[str, ...]
    write_folders: tuple[str, ...]
    tools: frozenset[str]
    patterns: tuple[re.Pattern[str], ...]
    max_actions: int
    actions: int = 0
    lock: threading.Lock = field(default_factory=threading.Lock)

    def take(self) -> bool:
        with self.lock:
            if self.actions >= self.max_actions:
                return False
            self.actions += 1
            return True


def still_allowed(folders: list[str], access: str) -> tuple[str, ...]:
    """Folder amplop yang MASIH di dalam folder izin: yang sudah dicabut tidak boleh terbuka lewat jadwal."""
    return tuple(folder for folder in folders if folder_gate.covered(folder, access))


def load_for_run(job: dict[str, Any]) -> Optional[RunEnvelope]:
    """Amplop aktif untuk run job ini, atau None (tidak ada, belum disetujui, atau isi job berubah sejak disetujui). Tidak pernah melempar."""
    try:
        current = status(job["id"])
        if not current or not current["approved"] or current["envelope"] is None:
            return None
        envelope = current["envelope"]
        if (_row(job["id"]).get("envelope_hash") or "").startswith(GATED):
            envelope = {**envelope, "read_folders": still_allowed(envelope["read_folders"], "read"), "write_folders": still_allowed(envelope["write_folders"], "readwrite")}
        return RunEnvelope(
            job_id=job["id"],
            read_folders=tuple(map(audit.stored, envelope["read_folders"])),
            write_folders=tuple(map(audit.stored, envelope["write_folders"])),
            tools=frozenset(envelope["tools"]),
            patterns=tuple(re.compile(item) for item in envelope["shell_patterns"]),
            max_actions=int(envelope["max_actions"]),
        )
    except Exception as exc:  # noqa: BLE001 - gagal memuat = tanpa amplop (berhenti di needs_approval)
        logger.warning("amplop jadwal tidak dimuat: %s", type(exc).__name__)
        return None


def _within(canonical: str, folders: tuple[str, ...]) -> bool:
    return any(permissions._is_within(canonical, folder) for folder in folders)


def granted(envelope: Optional[RunEnvelope], canonical: str, access: str) -> bool:
    """Dipakai ``permissions.resolve_path``: jalur di luar folder izin biasa yang tercakup amplop (baca: folder baca atau tulis; tulis: folder tulis)."""
    if envelope is None:
        return False
    if access == "readwrite":
        return _within(canonical, envelope.write_folders)
    return _within(canonical, envelope.read_folders + envelope.write_folders)


def _paths(tool: str, args: dict[str, Any]) -> list[str]:
    if tool == "apply_patch":
        changes = args.get("changes")
        return [str(item.get("path") or "") for item in changes if isinstance(item, dict)] if isinstance(changes, list) else []
    if tool == "move_files":
        moves = args.get("moves")
        return [str(item.get(key) or "") for item in moves if isinstance(item, dict) for key in ("from", "to")] if isinstance(moves, list) else []
    return [str(args.get("path") or "")]


_PATHLIKE = re.compile(r"^(?:[A-Za-z]:[\\/]|\\\\|\\\?\?\\|/|\.\.|~)")


def _shell_ok(envelope: RunEnvelope, args: dict[str, Any]) -> tuple[bool, str]:
    command = str(args.get("command") or "")
    cwd = str(args.get("cwd") or "")
    if not cwd or not _within(audit.normalize(cwd), envelope.write_folders):
        return False, "shell folder is outside the approved write folders"
    if _FORBIDDEN_SYNTAX.search(command):
        return False, "redirection, substitution or variables are not allowed in an approved shell command"
    if _NETWORK.search(command):
        return False, "network, installers, interpreters and shells are never approved"
    segments = approval_policy._segments(command)
    if not segments:
        return False, "empty command"
    for tokens in segments:
        text = " ".join(tokens)
        if not any(pattern.search(text) for pattern in envelope.patterns):
            return False, f"command does not match an approved pattern: {text[:80]}"
        for token in tokens[1:]:
            if token.startswith("-"):
                continue
            if _PATHLIKE.match(token) and not (_within(audit.normalize(token), envelope.write_folders) or _within(audit.normalize(token), envelope.read_folders)):
                return False, f"path outside the approved folders: {token[:80]}"
            if ".." in re.split(r"[\\/]", token):
                return False, "parent-folder references are not allowed"
    return True, "approved shell pattern"


def allows(tool: str, args: dict[str, Any], envelope: Optional[RunEnvelope], *, hooks_forced: bool = False) -> tuple[bool, str]:
    """(boleh jalan tanpa kartu, alasan). Dipanggil dari ``tools_local.request_approval`` SESUDAH blocklist, aturan, dan izin sesi. Tidak pernah melempar."""
    try:
        if envelope is None:
            return False, "no approved envelope"
        if tool not in envelope.tools:
            return False, "tool is not in the approved envelope"
        if args.get("secrets") or hooks_forced:
            return False, "needs a card (secrets or hook)"
        if tool in WRITE_TOOLS:
            paths = [item for item in _paths(tool, args) if item]
            if not paths or not all(_within(audit.normalize(item), envelope.write_folders) and not permissions.is_protected(item) and not permissions.forbidden_reason(audit.normalize(item)) for item in paths):
                return False, "path is outside the approved write folders"
            if not checkpoints.ready():
                return False, "no rollback copy available"
        elif tool == "run_shell":
            ok, why = _shell_ok(envelope, args)
            if not ok:
                return False, why
        else:
            return False, "read tools never need a card"
        if not envelope.take():
            return False, f"the approved limit of {envelope.max_actions} actions per run is reached"
        return True, f"envelope job {envelope.job_id[:8]}"
    except Exception as exc:  # noqa: BLE001 - gagal menilai = kartu
        logger.warning("amplop gagal menilai: %s", type(exc).__name__)
        return False, "assessment failed"
