"""Pemindai penyimpanan (36.12b): pohon folder yang dibuat Works beserta ukuran dan status. HANYA MEMBACA.

Tidak menghapus, memindah, mengubah, atau mengunci apa pun; git dipanggil dengan ``--no-optional-locks``. Aturan status dan keamanan:
``docs/design/rencana-storage.md`` bagian 3 dan 4. Yang tidak dikenal, gagal diperiksa, atau berubah saat dipindai = Keep.
Hasil disimpan di memori. Path tidak pernah datang dari klien: tiap butir punya id buram, path disimpan di kunci ``_paths`` (untuk 36.12c).
"""

from __future__ import annotations

import logging
import os
import secrets
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, Optional

import executor
import local_models
import process_manager
import worktrees
from store import agent_runs, audit, db, retention

logger = logging.getLogger(__name__)

SAFE, CHECK, KEEP = "safe", "check", "keep"
FAILED = "Works could not check this."
CHANGED = "This changed while Works was measuring it."
NOT_YET = "Works could not check this yet. Scan again later."  # git melewati batas waktu (komputer sibuk)
LINK = "It is a link. Works does not follow links."
UNKNOWN = "Works does not know what this is, so it keeps it."
ENTRIES_PER_SECOND = 20_000  # 0 = tanpa batas (tes)
PACE_EVERY = 200
MAX_LISTED_FILES = 200
UNUSED_MODEL_DAYS = 30
GIT_TIMEOUT_SECONDS = 30

BROWSER_CACHES = (
    "component_crx_cache", "extensions_crx_cache", "ProvenanceData", "BrowserMetrics", "Crashpad", "GrShaderCache", "ShaderCache", "GraphiteDawnCache",
    "Default/Cache", "Default/Code Cache", "Default/GPUCache", "Default/DawnGraphiteCache", "Default/DawnWebGPUCache",
)
WINDOW_CACHES = ("Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache")
KEPT = {
    "whatsapp": "Your WhatsApp link and the files it needs.",
    "skills": "Your skills.",
    "skill-requests": "Skill requests that are not finished yet.",
    "bot-avatars": "Pictures of your Bots and Teams.",
    "plugins": "Your plugins.",
    "tool-data": "Data saved by your tools.",
    "engine-workspace": "Working folder of the coding engine.",
    "prompt-rules": "Rule updates that Works uses.",
}


class Cancelled(Exception):
    pass


class Busy(Exception):
    """Pembersih sedang berjalan."""


cleaning: Callable[[], bool] = lambda: False  # dipasang ``storage_clean``
STEPS = {"Works data": "works_data", "Coding task copies": "task_copies", "Temporary files": "temporary", "Local models": "models"}


@dataclass
class Measure:
    size: int = 0
    newest: float = 0.0
    failed: bool = False
    changed: bool = False
    link: bool = False

    def add(self, other: "Measure") -> None:
        self.size += other.size
        self.newest = max(self.newest, other.newest)
        self.failed |= other.failed
        self.changed |= other.changed
        self.link |= other.link


class Scanner:
    def __init__(self, cancel: threading.Event, progress: Optional[dict[str, Any]] = None) -> None:
        self.cancel = cancel
        self.progress = progress if progress is not None else {}
        self.started = time.time()
        self.clock = time.monotonic()
        self.entries = 0
        self.notes: list[str] = []
        self.only: Optional[set[str]] = None  # pemeriksaan ulang pembersih: hanya path ini yang diukur dan dinilai
        self.running_cwds = [_norm(item["cwd"]) for item in process_manager.list_processes() if item.get("status") == "running" and item.get("cwd")]

    # --- mengukur -------------------------------------------------------------------------------------------------

    def tick(self) -> None:
        self.entries += 1
        if self.entries % PACE_EVERY:
            return
        self.check_cancel()
        self.progress["entries"] = self.entries
        if not ENTRIES_PER_SECOND:
            return
        # Selalu jeda sebentar (walau di bawah batas) agar thread lain mendapat giliran.
        if self.cancel.wait(max(self.entries / ENTRIES_PER_SECOND - (time.monotonic() - self.clock), 0.001)):
            raise Cancelled

    def check_cancel(self) -> None:
        if self.cancel.is_set():
            raise Cancelled

    def measure(self, path: Path | str, skip: Iterable[Path] = ()) -> Measure:
        """Ukuran satu berkas/folder. Symlink dan junction tidak diikuti dan tidak dihitung."""
        self.check_cancel()
        total = Measure()
        skipped = {_norm(item) for item in skip}
        try:
            info = os.lstat(path)
        except FileNotFoundError:
            total.changed = True
            return total
        except OSError:
            total.failed = True
            return total
        if _is_link(info):
            total.link = True
            return total
        total.newest = info.st_mtime
        if not stat.S_ISDIR(info.st_mode):
            total.size = info.st_size
            total.changed = info.st_mtime >= self.started
            return total
        seen: list[tuple[str, int]] = []  # (folder, mtime) untuk diperiksa ulang: isi yang hilang/bertambah mengubahnya
        stack = [(os.fspath(path), info.st_mtime_ns)]
        while stack:
            folder, modified = stack.pop()
            self.tick()
            try:
                with os.scandir(folder) as entries:
                    for entry in entries:
                        self.tick()
                        if skipped and _norm(entry.path) in skipped:
                            continue
                        try:
                            child = entry.stat(follow_symlinks=False)
                            if _is_link(child):
                                continue
                            total.newest = max(total.newest, child.st_mtime)
                            if stat.S_ISDIR(child.st_mode):
                                stack.append((entry.path, os.lstat(entry.path).st_mtime_ns))
                            else:
                                total.size += child.st_size
                        except FileNotFoundError:
                            total.changed = True
                        except OSError:
                            total.failed = True
                seen.append((folder, modified))
            except FileNotFoundError:
                total.changed = True
            except OSError:
                total.failed = True
        for folder, modified in seen:
            self.check_cancel()
            try:
                total.changed |= os.lstat(folder).st_mtime_ns != modified
            except OSError:
                total.changed = True
        total.changed |= total.newest >= self.started
        return total

    def remainder(self, root: Path, listed: Iterable[Path]) -> Measure:
        return self.measure(root, listed) if self.only is None else Measure()

    def item(self, name: str, paths: list[Path], status: str, reason: str, loses: Optional[str] = None, *,
             location: Optional[Path] = None, measured: Optional[Measure] = None, skip: Iterable[Path] = ()) -> dict[str, Any]:
        stamps: dict[str, list[Any]] = {}  # [ukuran, mtime terbaru] per path: pembersih melewati yang isinya berubah
        if measured is None:
            measured = Measure()
            if self.only is None or any(str(path) in self.only for path in paths):
                for path in paths:
                    one = self.measure(path, skip)
                    stamps[str(path)] = [one.size, one.newest]
                    measured.add(one)
        # Berkas yang hilang/berubah atau gagal dibaca tidak boleh tetap "Safe"/"Check".
        if status != KEEP and (measured.link or measured.failed or measured.changed):
            status, reason, loses = KEEP, LINK if measured.link else FAILED if measured.failed else CHANGED, None
        elif measured.link:
            reason = LINK
        return {"id": secrets.token_hex(8), "name": name, "size": measured.size, "status": status, "reason": reason, "loses": loses,
                "location": str(location or (paths[0] if paths else "")) or None, "_paths": [str(path) for path in paths], "_stamps": stamps, "_loss": loses}

    # --- folder data Works ----------------------------------------------------------------------------------------

    def works_data(self) -> Optional[dict[str, Any]]:
        root, files, database = db.data_dir(), db.files_dir(), Path(db.db_path())
        db_files = [Path(f"{database}{suffix}") for suffix in ("", "-wal", "-shm")]
        handled = {_norm(path) for path in (*db_files, files)}
        children: list[dict[str, Any]] = []
        entries = self.listing(root, children)
        for entry in entries:
            if _norm(entry) in handled:
                continue
            self.progress["current"] = entry.name
            handler = {"browser-profile": self.browser_profile, "desktop": self.desktop, "backups": self.backups,
                       "tools": self.tool_versions, "tool-deps": self.tool_versions}.get(entry.name)
            if handler is None or _linked(entry):
                children.append(self.item(entry.name, [entry], KEEP, KEPT.get(entry.name, UNKNOWN)))
                continue
            node = self.guarded(entry, handler)
            if node:
                children.append(node)
        if files.exists() or _linked(files):
            children.append(self.item(files.name, [files], KEEP, LINK) if _linked(files) else self.guarded(files, self.files))
        present = [path for path in db_files if os.path.lexists(path)]
        if present:
            children.append(self.item(database.name, present, KEEP, "Your chats, memories, and settings."))
        return _folder("Works data", children, root) if children else None

    def guarded(self, path: Path, handler: Callable[[Path], dict[str, Any]]) -> dict[str, Any]:
        """Butir yang pemeriksaannya gagal (mis. berkas hilang di tengah jalan) = Keep; butir lain tetap ditampilkan."""
        try:
            return handler(path)
        except Cancelled:
            raise
        except Exception as exc:  # noqa: BLE001
            logger.warning("pindai penyimpanan, butir %s gagal: %s", path.name, type(exc).__name__)
            return self.item(path.name, [path], KEEP, FAILED)

    def listing(self, folder: Path, children: list[dict[str, Any]]) -> list[Path]:
        """Isi ``folder``; bila tidak bisa dibaca, satu butir Keep ditambahkan ke ``children``."""
        try:
            return sorted(folder.iterdir())
        except FileNotFoundError:
            return []
        except OSError:
            children.append(self.item(folder.name, [], KEEP, FAILED, location=folder, measured=Measure(failed=True)))
            return []

    def caches(self, root: Path, names: Iterable[str], status: str, reason: str) -> tuple[list[dict[str, Any]], list[Path]]:
        found = [root.joinpath(*name.split("/")) for name in names]
        # Induk yang berupa tautan membuat cache di bawahnya berada di luar folder ini.
        found = [path for path in found if os.path.lexists(path) and not any(_linked(parent) for parent in path.parents if parent != root and root in parent.parents)]
        return [self.item(path.relative_to(root).as_posix(), [path], status, reason) for path in found], found

    def browser_profile(self, root: Path) -> dict[str, Any]:
        in_use = os.path.lexists(root / "lockfile")  # Chromium memegangnya selama profil terbuka
        status, reason = (KEEP, "The agent browser is open.") if in_use else (SAFE, "The browser makes or downloads this again when it needs it.")
        children, found = self.caches(root, BROWSER_CACHES, status, reason)
        children.append(self.item("Sign-ins and settings", [], KEEP, "Your sign-ins in the agent browser. Deleting them signs you out.",
                                  location=root, measured=self.remainder(root, found)))
        return _folder("browser-profile", children, root)

    def desktop(self, root: Path) -> dict[str, Any]:
        names = list(WINDOW_CACHES)
        partitions = root / "Partitions"
        if partitions.is_dir() and not _linked(partitions):
            names += [f"Partitions/{entry.name}/{cache}" for entry in self.listing(partitions, []) if not _linked(entry) for cache in WINDOW_CACHES]
        children, found = self.caches(root, names, SAFE, "Works makes this again when it needs it.")
        children.append(self.item("Settings and history", [], KEEP, "Window settings, browser history, bookmarks, and logs.",
                                  location=root, measured=self.remainder(root, found)))
        return _folder("desktop", children, root)

    def backups(self, root: Path) -> dict[str, Any]:
        children: list[dict[str, Any]] = []
        dated: list[tuple[float, Path]] = []
        for entry in self.listing(root, children):
            if retention.BACKUP_NAME.match(entry.name) and entry.is_file() and not _linked(entry):
                dated.append((entry.stat().st_mtime, entry))
            else:
                children.append(self.item(entry.name, [entry], KEEP, UNKNOWN))
        newest: set[str] = set()
        for moment, path in sorted(dated, key=lambda pair: (pair[0], pair[1].name), reverse=True):
            if path.suffix not in newest:
                newest.add(path.suffix)
                children.append(self.item(path.name, [path], KEEP, "Your newest backup."))
            elif "-pre-migrate-v" in path.name:
                children.append(self.item(path.name, [path], SAFE, "Saved before an update. You have a newer backup."))
            else:
                day = datetime.fromtimestamp(moment).strftime("%Y-%m-%d")
                children.append(self.item(path.name, [path], CHECK, f"An older backup from {day}.", "You can no longer restore this backup."))
        return _folder("backups", children, root)

    def files(self, root: Path) -> dict[str, Any]:
        children: list[dict[str, Any]] = []
        for entry in self.listing(root, children):
            if _linked(entry):
                children.append(self.item(entry.name, [entry], KEEP, LINK))
            elif entry.name == "checkpoints":
                children.append(self.item(entry.name, [entry], CHECK, "Copies of files before an agent changed them.", "You can no longer undo those changes."))
            elif entry.name == "ai-generated":
                children.append(self.generated(entry))
            else:
                reason = "Files you attached to chats. They expire on their own." if entry.name == "chat-uploads" else UNKNOWN
                children.append(self.item(entry.name, [entry], KEEP, reason))
        return _folder(root.name, children, root)

    def generated(self, root: Path) -> dict[str, Any]:
        titles = {row["id"]: row["title"] for row in db.rows("SELECT id, title FROM conversations")}
        children: list[dict[str, Any]] = []
        media: list[tuple[int, Path, str]] = []
        for folder in self.listing(root, children):
            if folder.name not in titles or _linked(folder) or not folder.is_dir():
                reason = "Files from incognito chats. They are removed on their own." if folder.name == "incognito" else UNKNOWN
                children.append(self.item(folder.name, [folder], KEEP, reason))
                continue
            for path in self.listing(folder, children):
                self.tick()
                if _linked(path) or not path.is_file():
                    children.append(self.item(path.name, [path], KEEP, UNKNOWN))
                else:
                    media.append((path.stat().st_size, path, titles[folder.name] or "Untitled chat"))
        media.sort(key=lambda row: row[0], reverse=True)
        loses = "The chat stays, but this file disappears from it."
        for _, path, title in media[:MAX_LISTED_FILES]:
            children.append(self.item(path.name, [path], CHECK, f"Made in the chat “{title}”.", loses))
            children[-1]["_loss"] = "media"
        rest = [path for _, path, _ in media[MAX_LISTED_FILES:]]
        if rest:
            children.append(self.item(f"{len(rest)} smaller files", rest, CHECK, "Made in your chats.",
                                      "The chats stay, but these files disappear from them.", location=root))
            children[-1]["_loss"] = "media"
        return _folder("ai-generated", children, root)

    def tool_versions(self, root: Path) -> dict[str, Any]:
        """Safe hanya versi yang juga akan dibuang pembersihan versi tool (``tool_store.gc_versions``)."""
        keep = retention.get_settings()["tool_versions_keep"]
        children: list[dict[str, Any]] = []
        old: list[Path] = []
        for tool in self.listing(root, children):
            if _linked(tool) or not tool.is_dir():
                continue
            # dibaca langsung: hanya routers/supervisor.py yang boleh mengimpor supervisor
            known = {int(row["version"]): row["status"] for row in db.rows("SELECT version, status FROM registry_versions WHERE name = ?", (tool.name,))}
            stored = sorted((int(p.name[1:]) for p in self.listing(tool, children) if p.name[1:].isdigit() and p.is_dir() and not _linked(p)), reverse=True)
            for number in [n for n in stored if n in known and known[n] != "aktif"][max(keep, 0):]:
                old.append(tool / f"v{number}")
                children.append(self.item(f"{tool.name} v{number}", [tool / f"v{number}"], SAFE, "An old tool version that Works no longer uses."))
        children.append(self.item("Tools in use", [], KEEP, "Your tools and the versions you can go back to.", location=root, measured=self.remainder(root, old)))
        return _folder(root.name, children, root)

    # --- salinan tugas koding -------------------------------------------------------------------------------------

    def task_copies(self) -> Optional[dict[str, Any]]:
        repos = {row["path"] for row in audit.list_folders() if row["access"] == "readwrite"} | {row["repo"] for row in db.rows("SELECT DISTINCT repo FROM agent_runs")}
        runs = {row["worktree_id"]: row for row in db.rows("SELECT worktree_id, title, status FROM agent_runs")}
        projects: list[dict[str, Any]] = []
        for repo_text in sorted({_norm(r): r for r in repos}.values()):
            container = Path(repo_text) / worktrees.WORKTREES_DIR
            if not os.path.lexists(container):
                continue
            self.progress["current"] = Path(repo_text).name
            if _linked(container) or _linked(Path(repo_text)):
                projects.append(self.item(Path(repo_text).name, [container], KEEP, LINK))
                continue
            try:
                listed: dict[str, Any] | str = {item["id"]: item for item in worktrees.list_worktrees(repo_text, _git_runner)}
            except subprocess.TimeoutExpired:
                listed = NOT_YET
            except (OSError, subprocess.SubprocessError, worktrees.WorktreeError):
                listed = FAILED
            copies: list[dict[str, Any]] = []
            for path in self.listing(container, copies):
                if self.only is not None and str(path) not in self.only:
                    continue
                record = runs.get(path.name)
                status, reason, loses = self.judge_copy(Path(repo_text), path, listed, record)
                copies.append(self.item((record or {}).get("title") or path.name, [path], status, reason, loses))
                if isinstance(listed, dict) and path.name in listed and str(path) in copies[-1]["_stamps"]:
                    copies[-1]["_stamps"][str(path)].append(listed[path.name]["head"])  # commit baru berjumlah sama tetap terlihat
            if copies:
                projects.append(_folder(Path(repo_text).name, copies, container))
        return _folder("Coding task copies", projects, None) if projects else None

    def judge_copy(self, repo: Path, path: Path, listed: dict[str, Any] | str, record: Optional[dict[str, Any]]) -> tuple[str, str, Optional[str]]:
        self.check_cancel()
        if isinstance(listed, str):  # daftar worktree tidak terbaca: isinya alasan
            return KEEP, listed, None
        entry = listed.get(path.name)
        if entry is None or _linked(path) or not path.is_dir() or entry["branch"] != worktrees.BRANCH_PREFIX + path.name or _norm(entry["path"]) != _norm(path):
            return KEEP, "This is not a task copy that Works recognizes.", None
        if (record and record["status"] == "running") or self.in_use(path):
            return KEEP, "An agent is working here now.", None
        try:
            if record is None and time.time() - (path / ".git").stat().st_mtime < worktrees.ORPHAN_MIN_AGE_SECONDS:
                return KEEP, "Made less than a day ago.", None
            worktrees._assert_worktree_belongs(repo, path, _git_runner)
            # Filter git dari config repo adalah perintah yang akan dijalankan ``git status``; repo seperti itu tidak dibuka.
            config = _git(path, "config", "--show-scope", "--get-regexp", r"^filter\..*\.(clean|process)$")
            if config.returncode not in (0, 1) or any(line.startswith((b"local", b"worktree")) for line in config.stdout.splitlines()):
                return KEEP, "This project runs its own git filters, so Works did not look inside.", None
            status = _git(path, "status", "--porcelain", "-z", "--ignored", "--untracked-files=normal", "--ignore-submodules=all")
            flags = _git(path, "ls-files", "-v", "-z")
            index = _git(path, "ls-files", "-s", "-z")
            ahead = _git(path, "rev-list", "--count", "HEAD", "--not", f"--exclude={worktrees.BRANCH_PREFIX}*", "--branches",
                         *[f"--glob=refs/remotes/*/{name}" for name in worktrees.MAIN_BRANCH_NAMES])
            if any(result.returncode != 0 for result in (status, flags, index, ahead)):
                return KEEP, FAILED, None
            commits = int(ahead.stdout.strip())
        except subprocess.TimeoutExpired:
            return KEEP, NOT_YET, None
        except (OSError, ValueError, subprocess.SubprocessError, worktrees.WorktreeError):
            return KEEP, FAILED, None
        changed = [item for item in status.stdout.split(b"\0") if item[2:3] == b" "]
        hidden = any(item[:1].islower() or item[:1] == b"S" for item in flags.stdout.split(b"\0"))
        submodule = any(item.startswith(b"160000 ") for item in index.stdout.split(b"\0"))
        reasons: list[str] = []
        losses: list[str] = []
        if commits:
            reasons.append(f"Not merged. Has {commits} commit{'s' if commits > 1 else ''} only in this copy's branch.")
            losses.append(f"{commits} commit{'s are' if commits > 1 else ' is'} lost for good. {'They' if commits > 1 else 'It'} cannot be recovered.")
        if changed:
            count = len(changed)
            reasons.append(f"Has {count} changed, new, or ignored item{'s' if count > 1 else ''} that were never committed.")
            losses.append(f"{count} uncommitted item{'s are' if count > 1 else ' is'} lost for good.")
        if hidden or submodule:
            reasons.append("Some files are hidden from git, so Works cannot tell if they changed.")
            losses.append("Changes that git does not show are lost for good.")
        if reasons:
            return CHECK, " ".join(reasons), " ".join(losses)
        return SAFE, "No changes or commits would be lost.", None

    def in_use(self, path: Path) -> bool:
        base = _norm(path)
        return any(cwd == base or cwd.startswith(base + os.sep) for cwd in self.running_cwds)

    # --- folder sementara -----------------------------------------------------------------------------------------

    def temporary(self) -> Optional[dict[str, Any]]:
        base = Path(tempfile.gettempdir())
        cutoff = self.started - retention.TEMP_MAX_AGE_SECONDS
        groups: dict[tuple[str, str, str], tuple[list[Path], Measure]] = {}
        failed: list[dict[str, Any]] = []
        self.progress["current"] = "Temporary files"
        entries = self.listing(base, failed) if self.only is None else [Path(p) for p in self.only if Path(p).parent == base and os.path.lexists(p)]
        stamps: dict[str, list[Any]] = {}
        for entry in entries:
            if not entry.name.startswith("works-"):
                continue
            self.tick()
            measured = self.measure(entry)
            stamps[str(entry)] = [measured.size, measured.newest]
            prefix = next((p for p in retention.TEMP_PREFIXES if entry.name.startswith(p)), None)
            if prefix is None:
                label, status, reason = "Other works-* items", KEEP, UNKNOWN
            else:
                label, status, reason = f"{prefix}*", KEEP, ""
                if measured.link:
                    reason = LINK
                elif measured.failed:
                    reason = FAILED
                elif self.in_use(entry):
                    reason = "In use now."
                elif measured.changed or measured.newest >= cutoff:
                    reason = "Used in the last day."
                else:
                    status, reason = SAFE, "Left over from work that has ended."
            paths, total = groups.setdefault((label, status, reason), ([], Measure()))
            paths.append(entry)
            total.add(measured)
        children = failed
        for (label, status, reason), (paths, total) in sorted(groups.items()):
            # Status sudah diputuskan per entri; tanda gagal/berubah tidak dihitung lagi untuk kelompoknya.
            node = self.item(label, paths, status, reason, location=base, measured=Measure(size=total.size))
            node["count"] = len(paths)
            node["_stamps"] = {str(path): stamps[str(path)] for path in paths}
            children.append(node)
        return _folder("Temporary files", children, base) if children else None

    # --- model lokal ----------------------------------------------------------------------------------------------

    def models(self) -> Optional[dict[str, Any]]:
        installed = local_models.installed_models()  # hanya GET ke server yang sudah berjalan
        if installed is None:
            self.notes.append("Ollama is not running, so local models are not listed.")
            return None
        since = (datetime.now(timezone.utc) - timedelta(days=UNUSED_MODEL_DAYS))
        names = {row["model_id"]: row["remote_name"] for row in db.rows("SELECT model_id, remote_name FROM provider_models")}
        in_role = {_model(names.get(row["model_id"], row["model_id"])) for row in db.rows("SELECT model_id FROM role_routes")}
        used = {_model(names.get(row["model_id"], row["model_id"]))
                for row in db.rows("SELECT DISTINCT model_id FROM usage_calls WHERE day >= ? AND model_id IS NOT NULL", (since.strftime("%Y-%m-%d"),))}
        children = []
        for model in installed:
            name, loses = model["name"], None
            if _model(name) in in_role:
                status, reason = KEEP, "Used in Roles."
            elif _model(name) in used:
                status, reason = KEEP, f"Used in the last {UNUSED_MODEL_DAYS} days."
            elif not _older_than(model.get("modified_at"), since):
                status, reason = KEEP, f"Added in the last {UNUSED_MODEL_DAYS} days, or the date is unknown."
            else:
                status, reason, loses = CHECK, f"Works has not used it for {UNUSED_MODEL_DAYS} days.", "You need to download it again to use it."
            node = self.item(name, [], status, reason, loses, measured=Measure(size=model["size_bytes"] or 0))
            node["_model"] = name
            node["_stamps"] = {name: [model["size_bytes"] or 0, model.get("modified_at")]}
            children.append(node)
        return _folder("Local models", children, None) if children else None


def _folder(name: str, children: list[dict[str, Any]], location: Optional[Path]) -> dict[str, Any]:
    return {"id": secrets.token_hex(8), "name": name, "size": sum(child["size"] for child in children), "status": None, "reason": None, "loses": None,
            "location": str(location) if location else None, "children": sorted(children, key=lambda child: child["size"], reverse=True)}


def leaves(node: dict[str, Any]) -> Iterable[dict[str, Any]]:
    if "children" not in node:
        yield node
        return
    for child in node["children"]:
        yield from leaves(child)


def _norm(path: Path | str) -> str:
    return os.path.normcase(os.path.abspath(path))


def _is_link(info: os.stat_result) -> bool:
    """Symlink atau reparse point pengganti nama (junction/mount point) di Windows."""
    return stat.S_ISLNK(info.st_mode) or getattr(info, "st_reparse_tag", 0) in (0xA0000003, 0xA000000C)


def _linked(path: Path) -> bool:
    try:
        return _is_link(os.lstat(path))
    except OSError:
        return False


def _model(name: str) -> str:
    return name.removesuffix(":latest").lower()


def _older_than(stamp: Any, since: datetime) -> bool:
    try:
        return datetime.fromisoformat(str(stamp)) < since
    except (ValueError, TypeError):
        return False


def _git_runner(argv, timeout: float, cwd: Optional[str] = None) -> subprocess.CompletedProcess:
    """Git yang tidak menulis: tanpa kunci opsional (indeks tidak ditulis ulang), tanpa mengunduh objek partial clone, tanpa prompt."""
    env = executor.minimal_env({"GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1", "GIT_OPTIONAL_LOCKS": "0", "GIT_NO_LAZY_FETCH": "1"})
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    return subprocess.run([argv[0], "--no-optional-locks", *argv[1:]], capture_output=True, timeout=min(timeout, GIT_TIMEOUT_SECONDS), env=env, cwd=cwd,
                          stdin=subprocess.DEVNULL, creationflags=flags)


def _git(path: Path, *args: str) -> subprocess.CompletedProcess:
    return _git_runner(["git", "-c", worktrees.HOOKS_OFF, "-c", "core.fsmonitor=false", "-c", "core.longpaths=true", "-C", str(path), *args], GIT_TIMEOUT_SECONDS)


def scan(cancel: threading.Event, progress: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """Satu pemindaian penuh. ``Cancelled`` bila ``cancel`` diset. Bagian yang gagal dicatat di ``notes``; bagian lain tetap jalan."""
    scanner = Scanner(cancel, progress)
    tree = []
    for label, method in STEPS.items():
        scanner.check_cancel()
        try:
            node = getattr(scanner, method)()
        except Cancelled:
            raise
        except Exception as exc:  # noqa: BLE001 - satu bagian gagal = bagian itu tidak ditawarkan untuk dibersihkan
            logger.warning("pindai penyimpanan, bagian %s gagal: %s", label, type(exc).__name__)
            scanner.notes.append(f"{label} could not be checked.")
            continue
        if node:
            for leaf in leaves(node):
                leaf["_section"] = label
            tree.append(node)
    try:
        disk_free: Optional[int] = shutil.disk_usage(db.data_dir()).free
    except OSError:
        disk_free = None
    return {"tree": tree, "notes": scanner.notes, "disk_free": disk_free, "finished_at": db.now_iso()}


def public(value: Any) -> Any:
    """Tanpa kunci ``_...`` (path dan nama internal)."""
    if isinstance(value, dict):
        return {key: public(item) for key, item in value.items() if not key.startswith("_")}
    return [public(item) for item in value] if isinstance(value, list) else value


# --- pekerjaan latar: satu pemindaian pada satu waktu -------------------------------------------------------------

_lock = threading.Lock()
_cancel = threading.Event()
_thread: Optional[threading.Thread] = None
_state: dict[str, Any] = {"state": "idle", "started_at": None, "progress": {}, "result": None}


def view() -> dict[str, Any]:
    """``state``: idle, running, done, cancelled, error. ``result`` = hasil selesai terakhir (tetap ada selama pemindaian baru berjalan)."""
    with _lock:
        return {**_state, "progress": dict(_state["progress"]), "result": public(_state["result"])}


def start() -> dict[str, Any]:
    global _cancel, _thread
    with _lock:
        if cleaning():
            raise Busy
        if _thread is None or not _thread.is_alive():
            _cancel = threading.Event()
            _state.update(state="running", started_at=db.now_iso(), progress={"entries": 0, "current": None})
            _thread = threading.Thread(target=_work, args=(_cancel, _state["progress"]), name="storage-scan", daemon=True)
            _thread.start()
    return view()


def cancel() -> dict[str, Any]:
    _cancel.set()
    return view()


def wait(timeout: float) -> bool:
    thread = _thread
    if thread is not None:
        thread.join(timeout)
    return thread is None or not thread.is_alive()


def reset() -> None:
    global _thread
    _cancel.set()
    wait(30)
    with _lock:
        _thread = None
        _state.update(state="idle", started_at=None, progress={}, result=None)


def _work(cancel_event: threading.Event, progress: dict[str, Any]) -> None:
    result, state = None, "error"
    # Prioritas CPU sengaja tidak diturunkan: thread berprioritas rendah kelaparan sambil memegang GIL (menahan seluruh aplikasi),
    # dan git below-normal melewati batas waktunya di komputer sibuk. Pembatas lajunya ENTRIES_PER_SECOND.
    try:
        result = scan(cancel_event, progress)
        state = "cancelled" if cancel_event.is_set() else "done"
    except Cancelled:
        state = "cancelled"
    except Exception as exc:  # noqa: BLE001 - kegagalan pemindaian tidak boleh menjatuhkan aplikasi
        logger.warning("pindai penyimpanan gagal: %s", type(exc).__name__)
    with _lock:
        _state["state"] = state
        if state == "done":
            _state["result"] = result
