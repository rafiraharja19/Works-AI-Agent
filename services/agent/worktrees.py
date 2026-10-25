"""Git worktree terpisah untuk agent coding eksternal (15.12-a).

Agent eksternal tidak pernah bekerja di checkout utama: setiap tugas mendapat worktree baru di ``<repo>/.works-worktrees/<id>`` pada cabang
``works/agent-<id>``. Git dipanggil lewat ``subprocess`` dengan argv langsung (bukan lewat ``executor`` atau shell), tanpa hook (``core.hooksPath`` kosong),
tanpa prompt kredensial, dengan lingkungan minimal. Hanya folder ``readwrite`` yang diizinkan; folder harus akar repo, bukan tautan.

Modul ini tidak menjalankan agent, tidak menggabungkan hasil, dan tidak memanggil model.
"""

from __future__ import annotations

import os
import re
import secrets
import subprocess
from pathlib import Path
from typing import Any, Callable, Optional, Sequence

import permissions

WORKTREES_DIR = ".works-worktrees"
BRANCH_PREFIX = "works/agent-"
ID_PATTERN = re.compile(r"^[0-9a-f]{12}$")
REF_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/@~^-]{0,99}$")
GIT_TIMEOUT_SECONDS = 120
MAX_DIFF_BYTES = 1024 * 1024
MAX_WORKTREES = 8
HOOKS_OFF = "core.hooksPath=NUL" if os.name == "nt" else "core.hooksPath=/dev/null"
# Berkas yang tidak boleh ikut digabung otomatis; pemanggil merge (15.12-e) menolak atau meminta kartu terpisah.
SENSITIVE_PREFIXES = (".git/", ".github/workflows/", ".works-worktrees/")

GitRunner = Callable[[Sequence[str], float, Optional[str]], subprocess.CompletedProcess]


class WorktreeError(ValueError):
    """Masukan atau keadaan repo tidak memenuhi syarat; pesan aman untuk ditampilkan."""


def _git_runner(argv: Sequence[str], timeout: float, cwd: Optional[str] = None) -> subprocess.CompletedProcess:
    import executor

    env = executor.minimal_env({"GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1"})
    return subprocess.run(list(argv), capture_output=True, timeout=timeout, env=env, cwd=cwd, stdin=subprocess.DEVNULL)


def _git(runner: GitRunner, repo: Path | str, *args: str, timeout: float = GIT_TIMEOUT_SECONDS) -> subprocess.CompletedProcess:
    return runner(["git", "-c", HOOKS_OFF, "-c", "core.longpaths=true", "-C", str(repo), *args], timeout, None)


def _text(result: subprocess.CompletedProcess) -> str:
    return (result.stdout or b"").decode("utf-8", errors="replace").strip()


def _repo_root(folder: str, runner: GitRunner) -> Path:
    try:
        repo = permissions.resolve_path(folder, "readwrite")
    except permissions.PermissionDenied as exc:
        raise WorktreeError(str(exc)) from None
    if not repo.is_dir():
        raise WorktreeError("The folder does not exist.")
    if permissions.is_link_like(repo):
        raise WorktreeError("The folder is a link; use the real folder.")
    git_dir = repo / ".git"
    if not git_dir.is_dir() or permissions.is_link_like(git_dir):
        raise WorktreeError("The folder is not the root of a git repository.")
    top = _git(runner, repo, "rev-parse", "--show-toplevel")
    if top.returncode != 0 or os.path.normcase(os.path.realpath(_text(top))) != os.path.normcase(os.path.realpath(repo)):
        raise WorktreeError("The folder is not the root of a git repository.")
    return repo


def inspect_repo(folder: str, runner: GitRunner = _git_runner) -> Path:
    """Akar repo yang sah untuk dipakai (folder ``readwrite``, akar git, bukan tautan); ``WorktreeError`` bila tidak. Tidak mengubah apa pun."""
    return _repo_root(folder, runner)


def _worktree_path(repo: Path, worktree_id: str) -> Path:
    if not ID_PATTERN.match(worktree_id or ""):
        raise WorktreeError("The worktree id is not valid.")
    return repo / WORKTREES_DIR / worktree_id


def _ensure_container(repo: Path) -> Path:
    container = repo / WORKTREES_DIR
    if permissions.is_link_like(container):
        raise WorktreeError("The worktrees folder is a link.")
    container.mkdir(exist_ok=True)
    exclude = repo / ".git" / "info" / "exclude"
    exclude.parent.mkdir(exist_ok=True)
    current = exclude.read_text(encoding="utf-8", errors="replace") if exclude.exists() else ""
    if WORKTREES_DIR + "/" not in current.splitlines():
        with exclude.open("a", encoding="utf-8", newline="\n") as handle:
            handle.write(("" if current.endswith("\n") or not current else "\n") + WORKTREES_DIR + "/\n")
    return container


def create(folder: str, base_ref: str = "HEAD", runner: GitRunner = _git_runner) -> dict[str, Any]:
    """Buat worktree baru dari ``base_ref`` (bawaan HEAD). Menolak repo tanpa commit atau dengan perubahan terlacak yang belum disimpan."""
    repo = _repo_root(folder, runner)
    if not isinstance(base_ref, str) or not REF_PATTERN.match(base_ref) or ".." in base_ref:
        raise WorktreeError("The base ref is not valid.")
    head = _git(runner, repo, "rev-parse", "--verify", "--quiet", "HEAD^{commit}")
    if head.returncode != 0:
        raise WorktreeError("The repository has no commits yet.")
    base = _git(runner, repo, "rev-parse", "--verify", "--quiet", "--end-of-options", f"{base_ref}^{{commit}}")
    if base.returncode != 0:
        raise WorktreeError("The base ref was not found.")
    dirty = _git(runner, repo, "status", "--porcelain", "--untracked-files=no")
    if dirty.returncode != 0 or _text(dirty):
        raise WorktreeError("The repository has uncommitted changes; commit or stash them first.")
    if len(list_worktrees(folder, runner)) >= MAX_WORKTREES:
        raise WorktreeError(f"At most {MAX_WORKTREES} agent worktrees can exist; remove one first.")
    container = _ensure_container(repo)
    worktree_id = secrets.token_hex(6)
    path = container / worktree_id
    branch = BRANCH_PREFIX + worktree_id
    added = _git(runner, repo, "worktree", "add", "-b", branch, str(path), _text(base))
    if added.returncode != 0:
        raise WorktreeError("git could not create the worktree.")
    if not permissions.stays_inside(path, repo) or permissions.is_link_like(path):
        _git(runner, repo, "worktree", "remove", "--force", str(path))
        raise WorktreeError("The worktree ended up outside the repository.")
    return {"id": worktree_id, "path": str(path), "branch": branch, "base_commit": _text(base), "repo": str(repo)}


def list_worktrees(folder: str, runner: GitRunner = _git_runner) -> list[dict[str, Any]]:
    repo = _repo_root(folder, runner)
    result = _git(runner, repo, "worktree", "list", "--porcelain")
    if result.returncode != 0:
        raise WorktreeError("git could not list worktrees.")
    found: list[dict[str, Any]] = []
    entry: dict[str, str] = {}
    for line in (_text(result) + "\n\n").splitlines():
        if line.strip():
            key, _, value = line.partition(" ")
            entry[key] = value
            continue
        path = entry.get("worktree", "")
        name = Path(path).name if path else ""
        if ID_PATTERN.match(name) and Path(path).parent.name == WORKTREES_DIR:
            found.append({"id": name, "path": path, "branch": entry.get("branch", "").removeprefix("refs/heads/"), "head": entry.get("HEAD", "")})
        entry = {}
    return found


def remove(folder: str, worktree_id: str, runner: GitRunner = _git_runner) -> bool:
    """Hapus worktree dan cabangnya (hanya cabang ``works/agent-*``). ``False`` bila tidak ada."""
    repo = _repo_root(folder, runner)
    path = _worktree_path(repo, worktree_id)
    if permissions.is_link_like(path):
        raise WorktreeError("The worktree path is a link; remove it by hand.")
    if worktree_id not in {item["id"] for item in list_worktrees(folder, runner)}:
        return False
    removed = _git(runner, repo, "worktree", "remove", "--force", str(path))
    if removed.returncode != 0:
        raise WorktreeError("git could not remove the worktree.")
    _git(runner, repo, "branch", "-D", BRANCH_PREFIX + worktree_id)
    return True


def is_sensitive(relative_path: str) -> bool:
    """Berkas yang tidak boleh digabung otomatis: isi ``.git/``, alur kerja CI, dan berkas bernama rahasia."""
    normalized = relative_path.replace("\\", "/")
    while normalized.startswith("./"):
        normalized = normalized[2:]
    normalized = normalized.lstrip("/").lower()  # Windows/macOS tidak membedakan huruf besar-kecil
    if ".git" in normalized.split("/")[:-1] or normalized == ".git":  # .git di kedalaman berapa pun (submodule, repo bersarang)
        return True
    return any(normalized == prefix.rstrip("/") or normalized.startswith(prefix) for prefix in SENSITIVE_PREFIXES) or permissions.is_secret_filename(Path(normalized).name)


def diff(folder: str, worktree_id: str, base_commit: str, runner: GitRunner = _git_runner) -> dict[str, Any]:
    """Perubahan worktree terhadap ``base_commit``, termasuk berkas baru. Patch dipotong di ``MAX_DIFF_BYTES``; ``sensitive`` memuat berkas yang perlu perhatian."""
    repo = _repo_root(folder, runner)
    path = _worktree_path(repo, worktree_id)
    if not path.is_dir() or permissions.is_link_like(path):
        raise WorktreeError("The worktree was not found.")
    if not re.match(r"^[0-9a-f]{40}$", base_commit or ""):
        raise WorktreeError("The base commit is not valid.")
    staged = _git(runner, path, "add", "-A")
    if staged.returncode != 0:
        raise WorktreeError("git could not read the worktree changes.")
    names = _git(runner, path, "diff", "--cached", "--name-only", "-z", base_commit)
    stat = _git(runner, path, "diff", "--cached", "--stat", base_commit)
    patch = _git(runner, path, "diff", "--cached", "--no-color", "--no-ext-diff", base_commit)
    if names.returncode != 0 or patch.returncode != 0:
        raise WorktreeError("git could not compute the diff.")
    files = [item for item in (names.stdout or b"").decode("utf-8", errors="replace").split("\0") if item]
    raw = patch.stdout or b""
    return {
        "files": files,
        "sensitive": [item for item in files if is_sensitive(item)],
        "stat": _text(stat),
        "patch": raw[:MAX_DIFF_BYTES].decode("utf-8", errors="replace"),
        "truncated": len(raw) > MAX_DIFF_BYTES,
    }
