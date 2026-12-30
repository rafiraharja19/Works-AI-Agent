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
import time
from pathlib import Path
from typing import Any, Callable, Collection, Optional, Sequence

import permissions

WORKTREES_DIR = ".works-worktrees"
BRANCH_PREFIX = "works/agent-"
ID_PATTERN = re.compile(r"^[0-9a-f]{12}$")
REF_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/@~^-]{0,99}$")
GIT_TIMEOUT_SECONDS = 120
MAX_DIFF_BYTES = 1024 * 1024
MAX_WORKTREES = 8
ORPHAN_MIN_AGE_SECONDS = 86400  # salinan yang baru dibuat belum tentu sudah dicatat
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
    return runner(["git", "-c", HOOKS_OFF, "-c", "core.fsmonitor=false", "-c", "core.longpaths=true", "-C", str(repo), *args], timeout, None)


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


def create(folder: str, base_ref: str = "HEAD", runner: GitRunner = _git_runner, exempt: Collection[str] = ()) -> dict[str, Any]:
    """Buat worktree baru dari ``base_ref`` (bawaan HEAD). Menolak repo tanpa commit atau dengan perubahan terlacak yang belum disimpan. ``exempt`` = id salinan yatim: tidak dihitung pada batas."""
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
    if sum(item["id"] not in exempt for item in list_worktrees(folder, runner)) >= MAX_WORKTREES:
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
    try:
        _unlink_links(path)
    except OSError:
        raise WorktreeError("A link inside the worktree could not be removed; remove the worktree by hand.") from None
    removed = _git(runner, repo, "worktree", "remove", "--force", str(path))
    if removed.returncode != 0:
        raise WorktreeError("git could not remove the worktree.")
    _git(runner, repo, "branch", "-D", BRANCH_PREFIX + worktree_id)
    return True


def _unlink_links(root: Path) -> None:
    """Lepas symlink/junction di dalam salinan (tautannya saja) sebelum dihapus, supaya penghapusan tidak menjangkau targetnya."""
    for current, dirs, files in os.walk(root):
        for name in [*dirs, *files]:
            entry = os.path.join(current, name)
            if permissions.is_link_like(entry):
                os.rmdir(entry) if os.name == "nt" and os.path.isdir(entry) else os.unlink(entry)
                if name in dirs:
                    dirs.remove(name)  # os.walk mengikuti junction


def orphans(folder: str, known: Collection[str], runner: GitRunner = _git_runner) -> list[dict[str, str]]:
    """Salinan buatan Works (nama folder = akhiran cabang) tanpa catatan run dan berumur lebih dari sehari. Hanya membaca; yang tidak pasti dilewati."""
    repo = _repo_root(folder, runner)
    found: list[dict[str, str]] = []
    for item in list_worktrees(folder, runner):
        path = _worktree_path(repo, item["id"])
        if item["id"] in known or item["branch"] != BRANCH_PREFIX + item["id"]:
            continue
        if permissions.is_link_like(path) or permissions.is_link_like(path.parent) or os.path.normcase(os.path.realpath(path)) != os.path.normcase(os.path.realpath(item["path"])):
            continue
        try:
            if time.time() - (path / ".git").stat().st_mtime < ORPHAN_MIN_AGE_SECONDS:
                continue
            _assert_worktree_belongs(repo, path, runner)
        except (OSError, WorktreeError):
            continue
        base = _git(runner, repo, "merge-base", "HEAD", item["head"])
        if base.returncode == 0:
            found.append({"id": item["id"], "path": str(path), "branch": item["branch"], "base_commit": _text(base)})
    return found


def is_sensitive(relative_path: str) -> bool:
    """Berkas yang tidak boleh digabung otomatis: isi ``.git/``, alur kerja CI, dan berkas bernama rahasia."""
    normalized = relative_path.replace("\\", "/")
    while normalized.startswith("./"):
        normalized = normalized[2:]
    normalized = normalized.lstrip("/").lower()  # Windows/macOS tidak membedakan huruf besar-kecil
    if ".git" in normalized.split("/")[:-1] or normalized == ".git":  # .git di kedalaman berapa pun (submodule, repo bersarang)
        return True
    return any(normalized == prefix.rstrip("/") or normalized.startswith(prefix) for prefix in SENSITIVE_PREFIXES) or permissions.is_secret_filename(Path(normalized).name)


def _assert_worktree_belongs(repo: Path, path: Path, runner: GitRunner) -> None:
    """Worktree harus benar-benar bagian dari ``repo``: agent bisa menulis ulang berkas ``.git`` di worktree-nya agar menunjuk repo lain."""
    common = _git(runner, path, "rev-parse", "--git-common-dir")
    if common.returncode != 0:
        raise WorktreeError("The worktree is not a valid git worktree.")
    where = Path(_text(common))
    if not where.is_absolute():
        where = path / where
    if os.path.normcase(os.path.realpath(where)) != os.path.normcase(os.path.realpath(repo / ".git")):
        raise WorktreeError("The worktree does not belong to this repository.")


def _special_and_binary(path: Path, base_commit: str, runner: GitRunner) -> tuple[list[str], list[str]]:
    """(berkas tautan simbolik/submodul, berkas biner) pada perubahan yang sudah di-stage."""
    raw = _git(runner, path, "diff", "--cached", "--raw", "--no-abbrev", "--no-renames", "-z", base_commit)
    special: list[str] = []
    tokens = (raw.stdout or b"").decode("utf-8", errors="replace").split("\0")
    index = 0
    while index < len(tokens) - 1:
        meta = tokens[index]
        if meta.startswith(":"):
            fields = meta[1:].split()
            if len(fields) >= 2 and fields[1] in ("120000", "160000") and index + 1 < len(tokens):
                special.append(tokens[index + 1])
            index += 2
        else:
            index += 1
    numstat = _git(runner, path, "diff", "--cached", "--numstat", "--no-renames", "-z", base_commit)
    binary = []
    for entry in (numstat.stdout or b"").decode("utf-8", errors="replace").split("\0"):
        parts = entry.split("\t", 2)
        if len(parts) == 3 and parts[0] == "-" and parts[1] == "-":
            binary.append(parts[2])
    return special, binary


def guard_digest(folder: str, runner: GitRunner = _git_runner) -> str:
    """Sidik jari berkas ``.git`` yang bisa menjalankan perintah di luar Works (config, hooks, attributes, exclude) di repo utama.
    Dibandingkan sebelum dan sesudah run agent: bila berubah, agent mengubah repo di luar worktree-nya."""
    import hashlib

    repo = _repo_root(folder, runner)
    digest = hashlib.sha256()
    git_dir = repo / ".git"
    targets = [git_dir / "config", git_dir / "info" / "attributes", git_dir / "info" / "exclude"]
    hooks = git_dir / "hooks"
    if hooks.is_dir():
        targets += sorted(item for item in hooks.rglob("*") if item.is_file() or item.is_symlink())
    for item in targets:
        digest.update(str(item.relative_to(git_dir)).encode("utf-8", errors="replace") + b"\0")
        try:
            digest.update(b"L" + os.readlink(item).encode("utf-8", errors="replace") if item.is_symlink() else item.read_bytes()[:2_000_000])
        except OSError:
            digest.update(b"-")
        digest.update(b"\1")
    return digest.hexdigest()


def diff(folder: str, worktree_id: str, base_commit: str, runner: GitRunner = _git_runner) -> dict[str, Any]:
    """Perubahan worktree terhadap ``base_commit``, termasuk berkas baru. Patch dipotong di ``MAX_DIFF_BYTES``; ``sensitive`` memuat berkas yang perlu perhatian."""
    repo = _repo_root(folder, runner)
    path = _worktree_path(repo, worktree_id)
    if not path.is_dir() or permissions.is_link_like(path):
        raise WorktreeError("The worktree was not found.")
    if not re.match(r"^[0-9a-f]{40}$", base_commit or ""):
        raise WorktreeError("The base commit is not valid.")
    _assert_worktree_belongs(repo, path, runner)
    staged = _git(runner, path, "add", "-A")
    if staged.returncode != 0:
        raise WorktreeError("git could not read the worktree changes.")
    special, binary = _special_and_binary(path, base_commit, runner)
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
        "special": special,
        "binary": binary,
        "stat": _text(stat),
        "patch": raw[:MAX_DIFF_BYTES].decode("utf-8", errors="replace"),
        "truncated": len(raw) > MAX_DIFF_BYTES,
    }


# --- penggabungan (15.12-e) ----------------------------------------------------------------------------------------------

COMMIT_IDENTITY = ("-c", "user.name=Works coding agent", "-c", "user.email=agent@works.local")
MAIN_BRANCH_NAMES = ("main", "master", "trunk", "develop")


def current_branch(folder: str, runner: GitRunner = _git_runner) -> Optional[str]:
    """Cabang yang sedang di-checkout di repo utama, atau ``None`` bila HEAD terlepas (detached)."""
    repo = _repo_root(folder, runner)
    result = _git(runner, repo, "symbolic-ref", "--quiet", "--short", "HEAD")
    return _text(result) if result.returncode == 0 and _text(result) else None


def protected_files(folder: str, files: Sequence[str], runner: GitRunner = _git_runner) -> list[str]:
    """Berkas yang jalurnya di repo utama dilindungi Works (kode supervisor/izin/audit/migrasi saat repo adalah Works sendiri)."""
    repo = _repo_root(folder, runner)
    return [item for item in files if permissions.is_protected(repo / item)]


def diff_digest(patch: str) -> str:
    import hashlib

    return hashlib.sha256(patch.encode("utf-8", errors="replace")).hexdigest()


def blocked_files(folder: str, files: Sequence[str], runner: GitRunner = _git_runner, special: Sequence[str] = ()) -> list[str]:
    """Berkas yang membuat penggabungan otomatis ditolak: sensitif (``.git/``, CI, rahasia), terlindungi Works, atau tautan simbolik/submodul (``special``)."""
    return sorted({item for item in files if is_sensitive(item)} | set(protected_files(folder, files, runner)) | set(special))


def preflight_merge(folder: str, worktree_id: str, base_commit: str, target_branch: str, runner: GitRunner = _git_runner) -> tuple[Path, Path, dict[str, Any]]:
    """Semua syarat penggabungan tanpa mengubah apa pun selain menyiapkan indeks worktree: (repo, worktree, hasil diff). ``WorktreeError`` bila ada yang gagal.

    Menolak: berkas sensitif/terlindungi, perubahan terlacak yang belum disimpan di repo utama, HEAD terlepas, atau cabang selain yang sedang di-checkout."""
    repo = _repo_root(folder, runner)
    path = _worktree_path(repo, worktree_id)
    if not path.is_dir() or permissions.is_link_like(path):
        raise WorktreeError("The worktree was not found.")
    branch = current_branch(folder, runner)
    if branch is None:
        raise WorktreeError("The repository is on a detached HEAD; check out a branch first.")
    if branch != target_branch:
        raise WorktreeError(f"The branch {target_branch} is not checked out. Check it out yourself first; Works never switches branches.")
    dirty = _git(runner, repo, "status", "--porcelain", "--untracked-files=no")
    if dirty.returncode != 0 or _text(dirty):
        raise WorktreeError("The repository has uncommitted changes; commit or stash them first.")
    result = diff(folder, worktree_id, base_commit, runner)  # menyiapkan indeks worktree (add -A) dan daftar berkas
    if not result["files"]:
        raise WorktreeError("The agent made no changes to merge.")
    blocked = blocked_files(folder, result["files"], runner, result["special"])
    if blocked:
        raise WorktreeError("These files are protected and are never merged automatically: " + ", ".join(blocked[:10]))
    if result["truncated"]:
        raise WorktreeError("The changes are too large to review in full, so they are not merged automatically. Review the worktree and merge by hand.")
    return repo, path, result


def merge(folder: str, worktree_id: str, base_commit: str, target_branch: str, message: str, runner: GitRunner = _git_runner) -> dict[str, Any]:
    """Gabungkan hasil worktree ke ``target_branch`` (harus cabang yang SEDANG di-checkout; tidak pernah berpindah cabang) dengan ``--no-ff``.

    Syarat diperiksa ``preflight_merge``. Konflik tidak dipaksa: merge dibatalkan (``--abort``) dan berkas konflik dilaporkan. Perubahan agent di-commit
    lebih dulu di cabang worktree-nya sendiri."""
    repo, path, result = preflight_merge(folder, worktree_id, base_commit, target_branch, runner)
    committed = _git(runner, path, *COMMIT_IDENTITY, "commit", "-q", "-m", f"Coding agent changes ({worktree_id})")
    if committed.returncode != 0:
        raise WorktreeError("git could not commit the agent changes.")
    head = _text(_git(runner, path, "rev-parse", "HEAD"))
    merged = _git(runner, repo, *COMMIT_IDENTITY, "merge", "--no-ff", "--no-edit", "-m", message, BRANCH_PREFIX + worktree_id)
    if merged.returncode != 0:
        conflicts = [item for item in _text(_git(runner, repo, "diff", "--name-only", "--diff-filter=U")).splitlines() if item]
        _git(runner, repo, "merge", "--abort")
        if conflicts:
            raise WorktreeError("The merge has conflicts in: " + ", ".join(conflicts[:10]) + ". Nothing was changed; resolve it by hand.")
        raise WorktreeError("git could not merge the changes. Nothing was changed.")
    return {"merged": True, "branch": target_branch, "commit": _text(_git(runner, repo, "rev-parse", "HEAD")), "agent_commit": head, "files": result["files"]}


# --- info git, baca saja (14b 3.5) --------------------------------------------------------------------------------------

INFO_TIMEOUT_SECONDS = 3
INFO_CACHE_SECONDS = 10
MAX_INFO_BRANCHES = 50
_GITHUB_URL = re.compile(r"^(?:https?://(?:[^/@]*@)?|ssh://(?:[^/@]*@)?|git@)github\.com[:/]+([A-Za-z0-9][A-Za-z0-9._-]*)/([A-Za-z0-9._-]+?)(?:\.git)?/?$", re.IGNORECASE)
_info_cache: dict[str, tuple[float, Optional[dict[str, Any]]]] = {}


def github_repo(url: str) -> Optional[str]:
    """``owner/name`` dari URL remote GitHub (https/ssh/scp); ``None`` untuk host lain. Kredensial di URL tidak pernah ikut keluar."""
    match = _GITHUB_URL.match((url or "").strip())
    return f"{match.group(1)}/{match.group(2)}" if match else None


def git_info(folder: str, runner: GitRunner = _git_runner) -> Optional[dict[str, Any]]:
    """Info git folder kerja (cabang, worktree, repo GitHub, cabang lokal, worktree); ``None`` bila bukan repo. Hanya membaca; cache 10 dtk per folder."""
    key = os.path.normcase(os.path.abspath(folder))
    now = time.monotonic()
    hit = _info_cache.get(key)
    if hit and now - hit[0] < INFO_CACHE_SECONDS:
        return hit[1]
    info = _collect_git_info(folder, runner)
    if len(_info_cache) > 64:
        _info_cache.clear()
    _info_cache[key] = (now, info)
    return info


def _parse_worktree_list(listing: str) -> list[dict[str, str]]:
    found: list[dict[str, str]] = []
    for block in listing.replace("\r\n", "\n").split("\n\n"):
        fields = dict(line.partition(" ")[::2] for line in block.splitlines() if line.strip())
        if fields.get("worktree"):
            found.append({"path": fields["worktree"], "branch": fields.get("branch", "").removeprefix("refs/heads/"), "head": fields.get("HEAD", "")[:7]})
    return found


def _collect_git_info(folder: str, runner: GitRunner) -> Optional[dict[str, Any]]:
    if not folder or not Path(folder).is_dir():
        return None

    def run(*args: str) -> Optional[str]:
        try:
            result = _git(runner, folder, *args, timeout=INFO_TIMEOUT_SECONDS)
        except (OSError, subprocess.SubprocessError):
            return None
        return _text(result) if result.returncode == 0 else None

    dirs = run("rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir")
    if not dirs:
        return None
    git_dir, _, common = dirs.partition("\n")
    branch = run("symbolic-ref", "--quiet", "--short", "HEAD")
    if not branch:
        sha = run("rev-parse", "--short=7", "HEAD")
        branch = f"detached@{sha}" if sha else "detached"
    url = run("config", "--get", "remote.origin.url") or ""
    branches = (run("for-each-ref", "--format=%(refname:short)", "--count=%d" % MAX_INFO_BRANCHES, "refs/heads") or "").splitlines()
    worktrees = _parse_worktree_list(run("worktree", "list", "--porcelain") or "")
    same = os.path.normcase(os.path.realpath(git_dir)) == os.path.normcase(os.path.realpath(common.strip()))
    return {"branch": branch, "is_worktree": not same, "repo": github_repo(url), "branches": branches, "worktrees": worktrees}


def info_line(info: Optional[dict[str, Any]]) -> str:
    """Satu baris konteks agen: ``Git: owner/repo @ cabang (worktree)``; '' bila bukan repo."""
    if not info:
        return ""
    return "Git: " + (f"{info['repo']} @ " if info["repo"] else "") + info["branch"] + (" (worktree)" if info["is_worktree"] else "")


# --- ganti branch / pilih worktree (14b 3.6) ------------------------------------------------------------------------------

BRANCH_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$")  # tanpa awalan "-", spasi, "@{-1}", "~", "^", ":"
DIRTY_MESSAGE = "Commit atau simpan perubahan dulu."


def invalidate_info(*folders: str) -> None:
    for folder in folders:
        _info_cache.pop(os.path.normcase(os.path.abspath(folder)), None)


def _folder_repo(folder: str, runner: GitRunner) -> str:
    """Akar checkout (repo biasa atau worktree tertaut) dari folder kerja; ``WorktreeError`` bila bukan repo git."""
    if not folder or not Path(folder).is_dir():
        raise WorktreeError("The work folder does not exist.")
    try:
        top = _git(runner, folder, "rev-parse", "--show-toplevel", timeout=INFO_TIMEOUT_SECONDS)
    except (OSError, subprocess.SubprocessError):
        raise WorktreeError("git did not respond.") from None
    if top.returncode != 0 or not _text(top):
        raise WorktreeError("The work folder is not a git repository.")
    return _text(top)


def switch_branch(folder: str, branch: str, runner: GitRunner = _git_runner) -> dict[str, str]:
    """``git switch -- <branch>`` untuk cabang LOKAL yang sudah ada, hanya bila pohon kerja bersih. Tanpa stash/reset otomatis.

    Pemanggil wajib sudah menolak giliran agen yang sedang berjalan. Mengembalikan ``{"from", "to"}``."""
    if not isinstance(branch, str) or not BRANCH_NAME.match(branch) or ".." in branch or branch.endswith((".", "/", ".lock")):
        raise WorktreeError("The branch name is not valid.")
    repo = _folder_repo(folder, runner)
    if _git(runner, repo, "check-ref-format", "--branch", branch, timeout=INFO_TIMEOUT_SECONDS).returncode != 0:
        raise WorktreeError("The branch name is not valid.")
    if _git(runner, repo, "show-ref", "--verify", "--quiet", f"refs/heads/{branch}", timeout=INFO_TIMEOUT_SECONDS).returncode != 0:
        raise WorktreeError("That branch does not exist locally.")
    dirty = _git(runner, repo, "status", "--porcelain")
    if dirty.returncode != 0:
        raise WorktreeError("git could not read the repository status.")
    if _text(dirty):
        raise WorktreeError(DIRTY_MESSAGE)
    before = _text(_git(runner, repo, "symbolic-ref", "--quiet", "--short", "HEAD")) or "detached"
    if _git(runner, repo, "switch", "--", branch).returncode != 0:
        raise WorktreeError("git could not switch the branch (it may be checked out in another worktree).")
    invalidate_info(folder, repo)
    return {"from": before, "to": branch}


def resolve_worktree(folder: str, path: str, runner: GitRunner = _git_runner) -> str:
    """Jalur worktree (dari ``git worktree list`` repo folder kerja ini) yang cocok dengan ``path``; ``WorktreeError`` bila bukan anggota repo yang sama."""
    if not isinstance(path, str) or not path.strip() or "\x00" in path:
        raise WorktreeError("The worktree path is not valid.")
    repo = _folder_repo(folder, runner)
    listing = _git(runner, repo, "worktree", "list", "--porcelain", timeout=INFO_TIMEOUT_SECONDS)
    if listing.returncode != 0:
        raise WorktreeError("git could not list worktrees.")
    wanted = os.path.normcase(os.path.realpath(path))
    for item in _parse_worktree_list(_text(listing)):
        if os.path.normcase(os.path.realpath(item["path"])) == wanted:
            return item["path"]
    raise WorktreeError("That path is not a worktree of this repository.")
