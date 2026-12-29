"""Penyimpanan, pemasangan, pembaruan, dan penggunaan skill (Fase 7).

Aturan inti (lihat docs/skills.md):

* Folder ``<data>/skills/<name>/`` adalah sumber kebenaran; SQLite hanya indeks. Hash isi dicatat saat disetujui dan diperiksa tiap
  ``use_skill``: skill yang berubah di luar alur persetujuan ditandai ``tampered`` dan tidak dipakai.
* Skill baru DAN pembaruan selalu lewat antrean (``stage`` -> ``approve``/``reject``); sebelum disetujui isinya hanya ada di ``.staging``.
* Pembaruan menampilkan diff; versi lama disimpan untuk ``rollback``. Tidak ada pembaruan diam-diam dan tidak ada tarikan otomatis
  dari marketplace.
* ``allowed-tools`` hanya dicatat sebagai permintaan; skill tidak pernah menambah izin.
"""

from __future__ import annotations

from agent_context import assembler
from agent_context.loader import render
import difflib
import json
import os
import re
import shutil
import stat
import subprocess
import tempfile
import zipfile
from pathlib import Path
from typing import AbstractSet, Any, Callable, Optional, Sequence

import skill_format
from bot_memory import neutralize
import skill_requirements
from store import audit, db

MAX_ZIP_ENTRIES = 500
MAX_DIFF_CHARS = 20_000
MAX_LISTED_SKILLS = 40
MAX_SKILL_FILE_CHARS = 20_000
GIT_TIMEOUT_SECONDS = 120


class SkillError(ValueError):
    """Operasi skill ditolak (validasi, status, atau integritas)."""


# --- lokasi --------------------------------------------------------------------------------------------------------


def skills_dir() -> Path:
    configured = os.getenv("WORKS_SKILLS_DIR", "").strip()
    return Path(configured) if configured else db.data_dir() / "skills"


def staging_dir() -> Path:
    return skills_dir() / ".staging"


def versions_dir() -> Path:
    return skills_dir() / ".versions"


def _rmtree(path: Path) -> None:
    def onerror(func, target, _exc):  # file read-only (mis. objek .git di Windows)
        os.chmod(target, stat.S_IWRITE)
        func(target)

    if path.exists():
        shutil.rmtree(path, onerror=onerror)


def find_links(root: Path) -> list[str]:
    """Jalur relatif symlink/junction di bawah ``root`` (``.git`` diabaikan). Tautan tidak diikuti dan tidak dimasuki."""
    found: list[str] = []
    for current, dirs, names in os.walk(root, followlinks=False):
        kept = []
        for entry in dirs:
            path = Path(current) / entry
            if path.is_symlink() or (hasattr(os.path, "isjunction") and os.path.isjunction(path)):
                found.append(path.relative_to(root).as_posix())
            elif entry != ".git":
                kept.append(entry)
        dirs[:] = kept
        found += [(Path(current) / name).relative_to(root).as_posix() for name in names if (Path(current) / name).is_symlink()]
    return sorted(found)


def _copy_tree(src: Path, dst: Path) -> None:
    _rmtree(dst)
    # symlinks=True: tautan disalin sebagai tautan (bukan isi targetnya), sehingga validator melihat dan menolaknya; ``find_links`` memeriksa lebih dulu.
    shutil.copytree(src, dst, symlinks=True, ignore=shutil.ignore_patterns(".git"))


# --- diff ----------------------------------------------------------------------------------------------------------


def _read_texts(root: Path) -> dict[str, Optional[str]]:
    out: dict[str, Optional[str]] = {}
    for path in sorted(p for p in root.rglob("*") if p.is_file()):
        try:
            out[path.relative_to(root).as_posix()] = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            out[path.relative_to(root).as_posix()] = None
    return out


def diff_dirs(old: Path, new: Path) -> str:
    """Diff terpadu semua file (biner hanya dilaporkan berubah/tidak), dipotong ke MAX_DIFF_CHARS."""
    before, after = _read_texts(old), _read_texts(new)
    chunks: list[str] = []
    for name in sorted(set(before) | set(after)):
        a, b = before.get(name), after.get(name)
        if name in before and name not in after:
            chunks.append(f"--- {name} (dihapus)\n")
        elif name not in before:
            chunks.append(f"+++ {name} (baru)\n" + ("".join("+" + line for line in (b or "").splitlines(True)) if b is not None else "[biner]\n"))
        elif a != b:
            if a is None or b is None:
                chunks.append(f"~~~ {name} (biner berubah)\n")
            else:
                chunks.append("".join(difflib.unified_diff(a.splitlines(True), b.splitlines(True), f"lama/{name}", f"baru/{name}")))
    text = "\n".join(chunks)
    return text[:MAX_DIFF_CHARS] + ("\n[... diff dipotong ...]" if len(text) > MAX_DIFF_CHARS else "")


# --- sumber --------------------------------------------------------------------------------------------------------


def _find_skill_root(base: Path) -> Path:
    if (base / skill_format.SKILL_FILE).is_file():
        return base
    candidates = [p for p in base.iterdir() if p.is_dir() and not p.name.startswith(".") and (p / skill_format.SKILL_FILE).is_file()]
    if len(candidates) == 1:
        return candidates[0]
    raise SkillError("SKILL.md was not found at the root of the source (or there is more than one skill).")


def extract_zip(path: Path, dest: Path) -> Path:
    """Ekstrak zip dengan aman (zip-slip, symlink, jumlah/ukuran) lalu kembalikan folder skill-nya."""
    safe_extract_zip(path, dest)
    return _find_skill_root(dest)


def safe_extract_zip(path: Path, dest: Path) -> None:
    """Ekstrak zip ke ``dest`` dengan penjagaan zip-slip, symlink, jumlah entri, dan ukuran. Dipakai skill dan plugin."""
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise SkillError("The zip has too many entries.")
        if sum(i.file_size for i in infos) > skill_format.MAX_TOTAL_BYTES * 2:
            raise SkillError("The zip contents are too large.")
        root = dest.resolve()
        for info in infos:
            if (info.external_attr >> 16) & 0o170000 == stat.S_IFLNK:
                raise SkillError(f"The zip contains a symlink: {info.filename}")
            target = (dest / info.filename).resolve()
            if root != target and root not in target.parents:
                raise SkillError(f"A zip entry escapes the destination folder: {info.filename}")
        archive.extractall(dest)


GitRunner = Callable[[Sequence[str], float], subprocess.CompletedProcess]


def _git_runner(argv: Sequence[str], timeout: float) -> subprocess.CompletedProcess:
    import executor

    env = executor.minimal_env({"GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1"})
    try:
        return subprocess.run(list(argv), capture_output=True, timeout=timeout, env=env)
    except subprocess.TimeoutExpired:  # batas waktu = kegagalan git biasa (SkillError di pemanggil), bukan galat 500 yang tak tertangkap
        return subprocess.CompletedProcess(list(argv), 124, b"", b"git timed out")


def fetch_git(url: str, dest: Path, subdir: Optional[str] = None, runner: GitRunner = _git_runner) -> tuple[Path, str]:
    """Clone dangkal ``https://`` ke ``dest`` (tanpa hook, tanpa protokol file/ssh). Mengembalikan (folder skill, commit)."""
    base, commit = clone_git(url, dest, subdir, runner)
    return _find_skill_root(base), commit


_COMMIT_SHA = re.compile(r"^[0-9a-f]{40}$")


def _git_hardening() -> list[str]:
    """Opsi ``git -c`` yang sama untuk semua perintah jaringan: tanpa hook, hanya https, tanpa konversi akhir baris (hash isi pin harus sama di semua mesin)."""
    return ["-c", "core.hooksPath=NUL" if os.name == "nt" else "core.hooksPath=/dev/null", "-c", "protocol.allow=never", "-c", "protocol.https.allow=always", "-c", "core.autocrlf=false"]


def _fetch_pinned(url: str, checkout: Path, commit: str, runner: GitRunner, subdir: Optional[str] = None) -> None:
    """Ambil tepat ``commit`` (19.1): ``fetch --depth 1`` per SHA; bila host tidak mengizinkan, clone penuh lalu checkout SHA itu. HEAD harus sama dengan ``commit``.

    Cepat (20.x): ambil TANPA blob (``--filter=blob:none``) lalu ``sparse-checkout`` hanya ``subdir``, sehingga repo besar (ratusan MB) tidak diunduh penuh: ±4 detik, bukan beberapa menit.
    Bila host menolak filter, jatuh ke ``fetch --depth 1`` biasa. Isi folder yang dihasilkan identik, jadi ``tree_hash`` tidak berubah."""
    hardening = _git_hardening()
    if runner(["git", "init", "-q", str(checkout)], 60).returncode != 0 or runner(["git", "-C", str(checkout), "remote", "add", "origin", url], 30).returncode != 0:
        raise SkillError("git init failed.")
    fetched = runner(["git", "-C", str(checkout), *hardening, "fetch", "--depth", "1", "--no-tags", "--filter=blob:none", "origin", commit], GIT_TIMEOUT_SECONDS)
    if fetched.returncode != 0:  # host tanpa dukungan filter: fetch dangkal biasa
        fetched = runner(["git", "-C", str(checkout), *hardening, "fetch", "--depth", "1", "--no-tags", "origin", commit], GIT_TIMEOUT_SECONDS)
    if fetched.returncode == 0:
        if subdir:
            if runner(["git", "-C", str(checkout), "sparse-checkout", "set", "--no-cone", "--", subdir.strip("/")], 30).returncode != 0:
                raise SkillError("git sparse-checkout failed.")
        target = "FETCH_HEAD"
    else:
        _rmtree(checkout)
        if runner(["git", *hardening, "clone", "--no-tags", "--", url, str(checkout)], GIT_TIMEOUT_SECONDS).returncode != 0:
            raise SkillError("git clone failed.")
        target = commit
    if runner(["git", "-C", str(checkout), *hardening, "checkout", "-q", "--detach", target], 60).returncode != 0:
        raise SkillError("The pinned commit could not be checked out.")
    head = runner(["git", "-C", str(checkout), "rev-parse", "HEAD"], 30)
    if head.returncode != 0 or (head.stdout or b"").decode("utf-8", errors="replace").strip()[:40] != commit:
        raise SkillError("The repository did not return the pinned commit.")


def clone_git(url: str, dest: Path, subdir: Optional[str] = None, runner: GitRunner = _git_runner, commit: Optional[str] = None) -> tuple[Path, str]:
    """Clone dangkal ``https://`` dan kembalikan (folder dasar/subdir, commit); pemanggil yang menafsirkan isinya. Dengan ``commit`` (40 hex) yang diambil tepat SHA itu."""
    if not re.match(r"^https://[^\s/]+/\S+$", url or ""):
        raise SkillError("Only https:// git URLs are supported.")
    authority = url.split("/", 3)[2]
    if "@" in authority:  # ``https://user:token@host/...``: URL disimpan di katalog, asal skill, dan audit; kredensial tidak boleh ikut
        raise SkillError("Do not put credentials in the repository URL.")
    if commit is not None and not _COMMIT_SHA.match(commit):
        raise SkillError("The pinned commit must be a full 40-character SHA.")
    checkout = dest / "repo"
    if subdir and (".." in Path(subdir).parts or Path(subdir).is_absolute() or subdir.startswith(("/", "\\")) or ":" in subdir or "\\" in subdir):
        raise SkillError("The subdirectory is not valid.")
    if commit is not None:
        _fetch_pinned(url, checkout, commit, runner, subdir)
    else:
        result = runner(["git", *_git_hardening(), "clone", "--depth", "1", "--single-branch", "--no-tags", "--", url, str(checkout)], GIT_TIMEOUT_SECONDS)
        if result.returncode != 0:
            raise SkillError("git clone failed.")
    head = runner(["git", "-C", str(checkout), "rev-parse", "HEAD"], 30)
    resolved = (head.stdout or b"").decode("utf-8", errors="replace").strip()[:40] if head.returncode == 0 else ""
    commit = resolved
    base = checkout / subdir if subdir else checkout
    if subdir and (".." in Path(subdir).parts or Path(subdir).is_absolute()):
        raise SkillError("The subdirectory is not valid.")
    if not base.is_dir():
        raise SkillError("The subdirectory was not found in the repository.")
    return base, commit


# --- antrean persetujuan -------------------------------------------------------------------------------------------


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _declared_name(src: Path) -> str:
    frontmatter, _body, problem = skill_format.split_frontmatter((src / skill_format.SKILL_FILE).read_text(encoding="utf-8", errors="replace"))
    name = (frontmatter or {}).get("name") if not problem else None
    if name is None and not problem and skill_format.valid_name(src.name):
        return src.name  # name hilang: validator memakai nama folder dan memberi peringatan ``name_derived``
    if not skill_format.valid_name(name):
        raise SkillError(problem or "name_invalid: the name in the frontmatter is not valid.")
    return name


def rename_skill_text(text: str, new_name: str) -> str:
    """Ganti ``name:`` di blok frontmatter SKILL.md (tambahkan bila belum ada); isi lain tidak berubah."""
    match = re.match(r"\A(---[ \t]*\r?\n)(.*?)(\r?\n---[ \t]*(?:\r?\n|\Z))", text, re.DOTALL)
    if match is None:
        raise SkillError("The SKILL.md has no frontmatter block.")
    head = match.group(2)
    if re.search(r"(?m)^name:", head):
        head = re.sub(r"(?m)^name:[ \t]*.*$", lambda _m: f"name: {new_name}", head, count=1)
    else:
        head = f"name: {new_name}\n" + head
    return text[: match.start(2)] + head + text[match.end(2) :]


def stage_as(src: Path, alias: str, *, source: str, origin: Optional[str] = None, proposed_by: str = "user", task_id: Optional[str] = None) -> dict[str, Any]:
    """Seperti ``stage`` tetapi skill dipasang dengan nama ``alias`` (nama di SKILL.md diganti pada salinan; sumber asli tidak berubah)."""
    if not skill_format.valid_name(alias):
        raise SkillError("name_invalid: the install name is not valid.")
    with tempfile.TemporaryDirectory(prefix="works-alias-") as scratch:
        target = Path(scratch) / alias
        _copy_tree(Path(src), target)
        skill_file = target / skill_format.SKILL_FILE
        skill_file.write_bytes(rename_skill_text(skill_file.read_bytes().decode("utf-8", errors="replace"), alias).encode("utf-8"))
        return stage(target, source=source, origin=origin, proposed_by=proposed_by, task_id=task_id)


def stage(src: Path, *, source: str, origin: Optional[str] = None, proposed_by: str = "user", task_id: Optional[str] = None) -> dict[str, Any]:
    """Validasi lalu taruh di antrean. Mengembalikan ``{"ok", "report", "proposal"?}``; yang tidak valid tidak masuk antrean."""
    src = Path(src)
    if not (src / skill_format.SKILL_FILE).is_file():
        return {"ok": False, "report": {"errors": ["skill_file_missing: SKILL.md was not found."]}}
    try:
        name = _declared_name(src)
    except SkillError as exc:
        return {"ok": False, "report": {"errors": [str(exc)]}}
    links = find_links(src)
    if links:  # sebelum menyalin: menyalin bisa mengikuti tautan ke berkas di luar sumber
        return {"ok": False, "report": {"errors": ["link_not_allowed: symlinks and junctions are not allowed: " + ", ".join(links[:3])]}}
    target = staging_dir() / name
    _copy_tree(src, target)
    report = skill_format.validate_skill_dir(target)  # nama folder staging = name, jadi aturan "sama dengan folder" tetap diuji
    if not report.ok:
        _rmtree(target)
        return {"ok": False, "report": report.as_dict()}
    live = skills_dir() / name
    existing = db.row("SELECT content_hash FROM agent_skills WHERE name = ?", (name,))
    if existing is not None and existing["content_hash"] == report.tree_hash:
        _rmtree(target)
        return {"ok": True, "unchanged": True, "report": report.as_dict()}
    kind = "update" if existing is not None else "new"
    diff = diff_dirs(live, target) if kind == "update" and live.is_dir() else None
    db.execute("DELETE FROM agent_skill_proposals WHERE name = ?", (name,))
    db.execute(
        "INSERT INTO agent_skill_proposals (name, kind, description, staged_hash, source, origin, requested_tools, warnings, diff, proposed_by, task_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (name, kind, report.description, report.tree_hash, source, origin, _json(report.requested_tools), _json(report.warnings), diff, proposed_by, task_id),
    )
    audit.record(f"skill:{name}", "admin", "asked", summary=f"{kind} skill dari {source}", detail={"proposed_by": proposed_by, "hash": report.tree_hash[:16]}, actor="user" if proposed_by == "user" else "agent", task_id=task_id)
    return {"ok": True, "report": report.as_dict(), "proposal": get_proposal(name)}


def get_proposal(name: str) -> Optional[dict[str, Any]]:
    row = db.row("SELECT * FROM agent_skill_proposals WHERE name = ?", (name,))
    return _decode(row)


def list_proposals() -> list[dict[str, Any]]:
    return [_decode(r) for r in db.rows("SELECT * FROM agent_skill_proposals ORDER BY created_at")]  # type: ignore[misc]


MAX_VIEW_CHARS = 20_000
MAX_VIEW_FILES = 200


def staged_view(name: str) -> Optional[dict[str, Any]]:
    """Usulan beserta isi yang akan disetujui (``SKILL.md`` dan daftar berkas), supaya pengguna melihat apa yang dipasang."""
    proposal = get_proposal(name)
    if proposal is None:
        return None
    staged = staging_dir() / name
    files: list[dict[str, Any]] = []
    content: Optional[str] = None
    if staged.is_dir():
        for path in sorted(staged.rglob("*")):
            if path.is_file() and len(files) < MAX_VIEW_FILES:
                files.append({"path": path.relative_to(staged).as_posix(), "size": path.stat().st_size})
        skill_file = staged / skill_format.SKILL_FILE
        if skill_file.is_file():
            content = skill_file.read_text(encoding="utf-8", errors="replace")[:MAX_VIEW_CHARS]
    return {**proposal, "content": content, "files": files}


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for key in ("requested_tools", "warnings", "requirements"):
        if isinstance(row.get(key), str):
            row[key] = json.loads(row[key])
    return row


def approve(name: str, *, actor: str = "user") -> dict[str, Any]:
    proposal = get_proposal(name)
    if proposal is None:
        raise SkillError("There is no proposal for that skill.")
    staged = staging_dir() / name
    report = skill_format.validate_skill_dir(staged)
    if not report.ok or report.tree_hash != proposal["staged_hash"]:
        raise SkillError("The staged content changed since it was proposed or is no longer valid; propose it again.")
    live = skills_dir() / name
    existing = db.row("SELECT * FROM agent_skills WHERE name = ?", (name,))
    revision = 1
    requirements = skill_requirements.parse_folder(staged)  # prasyarat dibaca dari SKILL.md yang disetujui (19.3)
    with db.transaction():
        if existing is not None:
            _archive(name, existing, live)
            revision = int(existing["revision"]) + 1
        skills_dir().mkdir(parents=True, exist_ok=True)
        _copy_tree(staged, live)
        db.execute(
            "INSERT INTO agent_skills (name, description, revision, content_hash, source, origin, license, requested_tools, disable_model_invocation, requirements, enabled, tampered, approved_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?) ON CONFLICT (name) DO UPDATE SET description = excluded.description, revision = excluded.revision, "
            "content_hash = excluded.content_hash, source = excluded.source, origin = excluded.origin, license = excluded.license, "
            "requested_tools = excluded.requested_tools, disable_model_invocation = excluded.disable_model_invocation, requirements = excluded.requirements, tampered = 0, approved_at = excluded.approved_at, updated_at = excluded.approved_at",
            (name, report.description, revision, report.tree_hash, proposal["source"], proposal["origin"], report.license, _json(report.requested_tools), int(report.disable_model_invocation), _json(requirements), db.now_iso()),
        )
        db.execute("DELETE FROM agent_skill_proposals WHERE name = ?", (name,))
    _rmtree(staged)
    audit.record(f"skill:{name}", "admin", "approved", summary=f"setujui skill rev {revision}", detail={"hash": report.tree_hash[:16], "kind": proposal["kind"]}, actor=actor)
    return get(name)  # type: ignore[return-value]


def reject(name: str) -> bool:
    removed = db.execute("DELETE FROM agent_skill_proposals WHERE name = ?", (name,)).rowcount > 0
    _rmtree(staging_dir() / name)
    if removed:
        audit.record(f"skill:{name}", "admin", "denied", summary="tolak usulan skill", actor="user")
    return removed


def _archive(name: str, row: dict[str, Any], live: Path) -> None:
    if live.is_dir():
        _copy_tree(live, versions_dir() / name / str(row["revision"]))
        db.execute(
            "INSERT OR REPLACE INTO agent_skill_versions (name, revision, content_hash, description) VALUES (?, ?, ?, ?)",
            (name, row["revision"], row["content_hash"], row["description"]),
        )


def rollback(name: str) -> dict[str, Any]:
    """Kembalikan isi revisi sebelumnya sebagai revisi BARU (riwayat tetap maju)."""
    row = db.row("SELECT * FROM agent_skills WHERE name = ?", (name,))
    previous = db.row("SELECT * FROM agent_skill_versions WHERE name = ? AND revision < ? ORDER BY revision DESC LIMIT 1", (name, row["revision"] if row else 0))
    if row is None or previous is None:
        raise SkillError("There is no previous version.")
    source_dir = versions_dir() / name / str(previous["revision"])
    report = skill_format.validate_skill_dir(source_dir, expected_name=name)
    if not report.ok or report.tree_hash != previous["content_hash"]:
        raise SkillError("The archive of the previous version is damaged.")
    live = skills_dir() / name
    new_revision = int(row["revision"]) + 1
    with db.transaction():
        _archive(name, row, live)
        _copy_tree(source_dir, live)
        db.execute(
            "UPDATE agent_skills SET revision = ?, content_hash = ?, description = ?, disable_model_invocation = ?, tampered = 0, updated_at = ? WHERE name = ?",
            (new_revision, previous["content_hash"], report.description, int(report.disable_model_invocation), db.now_iso(), name),
        )
    audit.record(f"skill:{name}", "admin", "approved", summary=f"rollback ke isi rev {previous['revision']}", actor="user")
    return get(name)  # type: ignore[return-value]


def remove(name: str) -> bool:
    row = get(name)
    if row is not None:
        import skill_secrets

        skill_secrets.clear_all(row)  # rahasia skill ikut dicabut (19.4)
    removed = db.execute("DELETE FROM agent_skills WHERE name = ?", (name,)).rowcount > 0
    db.execute("DELETE FROM agent_skill_versions WHERE name = ?", (name,))
    for folder in (skills_dir() / name, versions_dir() / name, staging_dir() / name):
        _rmtree(folder)
    db.execute("DELETE FROM agent_skill_proposals WHERE name = ?", (name,))
    if removed:
        audit.record(f"skill:{name}", "admin", "denied", summary="hapus skill", actor="user")
    return removed


# --- pemasangan dari sumber ----------------------------------------------------------------------------------------


def install(source: str, location: str, *, subdir: Optional[str] = None, git_runner: GitRunner = _git_runner) -> dict[str, Any]:
    """Pasang dari ``folder`` | ``zip`` | ``git``. Hasilnya SELALU masuk antrean persetujuan (tidak pernah langsung aktif)."""
    if source not in ("folder", "zip", "git"):
        raise SkillError("source must be folder, zip, or git.")
    with tempfile.TemporaryDirectory(prefix="works-skill-") as scratch:
        scratch_path = Path(scratch)
        origin = location
        if source == "folder":
            src = Path(location).expanduser()
            if not src.is_dir():
                raise SkillError("The source folder does not exist.")
            src = _find_skill_root(src)
        elif source == "zip":
            archive = Path(location).expanduser()
            if not archive.is_file():
                raise SkillError("The zip file does not exist.")
            try:
                src = extract_zip(archive, scratch_path / "zip")
            except zipfile.BadZipFile as exc:
                raise SkillError("The zip file is not valid.") from exc
        else:
            src, commit = fetch_git(location, scratch_path, subdir, git_runner)
            origin = f"{location}@{commit}" if commit else location
        return stage(src, source=source, origin=origin)


# --- indeks dan pemakaian ------------------------------------------------------------------------------------------


def get(name: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT s.*, d.deleted_at AS deleted_at FROM agent_skills s LEFT JOIN skill_deleted d ON d.name = s.name WHERE s.name = ?", (name,)))


def list_skills(include_deleted: bool = False) -> list[dict[str, Any]]:
    where = "" if include_deleted else " WHERE d.deleted_at IS NULL"
    return [_decode(r) for r in db.rows(f"SELECT s.*, d.deleted_at AS deleted_at FROM agent_skills s LEFT JOIN skill_deleted d ON d.name = s.name{where} ORDER BY s.name")]  # type: ignore[misc]


def soft_delete(name: str, *, actor: str = "user", reason: str = "") -> bool:
    """Hapus lunak: skill tidak dipakai dan tidak tampil, folder dan versi tetap ada sehingga bisa dipulihkan (``restore``)."""
    if db.row("SELECT 1 FROM agent_skills WHERE name = ?", (name,)) is None:
        return False
    changed = db.execute("INSERT OR IGNORE INTO skill_deleted (name, deleted_at) VALUES (?, ?)", (name, db.now_iso())).rowcount > 0
    if changed:
        audit.record(f"skill:{name}", "admin", "denied", summary="hapus lunak skill", detail={"reason": reason[:300]} if reason else None, actor=actor)
    return changed


def restore(name: str, *, actor: str = "user") -> bool:
    changed = db.execute("DELETE FROM skill_deleted WHERE name = ?", (name,)).rowcount > 0
    if changed:
        audit.record(f"skill:{name}", "admin", "approved", summary="pulihkan skill", actor=actor)
    return changed


def versions(name: str) -> list[dict[str, Any]]:
    return db.rows("SELECT * FROM agent_skill_versions WHERE name = ? ORDER BY revision DESC", (name,))


def set_enabled(name: str, enabled: bool) -> bool:
    return db.execute("UPDATE agent_skills SET enabled = ? WHERE name = ?", (int(enabled), name)).rowcount > 0


def record_outcome(name: str, success: bool) -> bool:
    column = "success_count" if success else "fail_count"
    return db.execute(f"UPDATE agent_skills SET {column} = {column} + 1 WHERE name = ?", (name,)).rowcount > 0


def usable(name: str) -> dict[str, Any]:
    """Baris skill bila aktif, tidak dimatikan, dan isinya masih sama dengan yang disetujui; selain itu ``SkillError``."""
    row = get(name)
    if row is None:
        raise SkillError("Skill not found.")
    if row.get("deleted_at"):
        raise SkillError("The skill was deleted (the owner can restore it).")
    if not row["enabled"]:
        raise SkillError("The skill is turned off.")
    if row["tampered"]:
        raise SkillError("The skill changed outside of an approval; approve it again or roll back.")
    folder = skills_dir() / name
    if not folder.is_dir() or skill_format.tree_hash(folder) != row["content_hash"]:
        db.execute("UPDATE agent_skills SET tampered = 1 WHERE name = ?", (name,))
        audit.record(f"skill:{name}", "admin", "blocked", summary="hash skill tidak cocok", actor="system")
        raise SkillError("The skill changed outside of an approval; it is not used.")
    return row


def load(name: str, file: Optional[str] = None, count: bool = True) -> dict[str, Any]:
    """Isi ``SKILL.md`` (tanpa frontmatter) + daftar file, atau satu file pendukung (mis. ``references/x.md``). Menaikkan ``use_count`` kecuali ``count=False`` (tampilan UI)."""
    row = usable(name)
    folder = (skills_dir() / name).resolve()
    if file is None:
        report = skill_format.validate_skill_dir(folder, expected_name=name)
        files = sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file() and p.name != skill_format.SKILL_FILE)
        if count:
            db.execute("UPDATE agent_skills SET use_count = use_count + 1 WHERE name = ?", (name,))
        return {"name": name, "revision": row["revision"], "instructions": report.body.strip()[:MAX_SKILL_FILE_CHARS], "files": files, "skill_dir": str(folder), "requested_tools": row["requested_tools"]}
    target = (folder / file).resolve()
    if folder not in target.parents or not target.is_file():
        raise SkillError("That file is not in the skill.")
    try:
        text = target.read_bytes().decode("utf-8")
    except UnicodeDecodeError:
        raise SkillError("A binary file cannot be read as text.") from None
    return {"name": name, "file": file, "content": text[:MAX_SKILL_FILE_CHARS], "truncated": len(text) > MAX_SKILL_FILE_CHARS}


_SKILL_VECTORS: dict[str, tuple[str, list[float]]] = {}  # nama -> (hash teks, vektor); vektor skill dihitung sekali per perubahan deskripsi


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm = (sum(x * x for x in a) ** 0.5) * (sum(y * y for y in b) ** 0.5)
    return dot / norm if norm else 0.0


def _semantic_scores(rows: list[dict[str, Any]], user_message: str, embedder: Callable[[list[str]], list[list[float]]]) -> Optional[dict[str, float]]:
    """Kemiripan makna (cosine) pesan pengguna dengan tiap skill. None bila embedding gagal (pemanggil jatuh ke kecocokan kata)."""
    query = (user_message or "").strip()
    if not query:
        return None
    try:
        texts = {r["name"]: f"{r['name']}: {r['description']}"[:600] for r in rows}
        missing = [name for name, text in texts.items() if _SKILL_VECTORS.get(name, ("", []))[0] != text]
        for start in range(0, len(missing), 50):
            batch = missing[start : start + 50]
            for name, vector in zip(batch, embedder([texts[name] for name in batch])):
                _SKILL_VECTORS[name] = (texts[name], vector)
        question = embedder([query[:500]])[0]
        return {name: _cosine(question, _SKILL_VECTORS[name][1]) for name in texts}
    except Exception:  # noqa: BLE001 - embedding hanya penambah relevansi, bukan syarat
        return None


def prompt_block(
    user_message: str = "",
    embedder: Optional[Callable[[list[str]], list[list[float]]]] = None,
    *,
    allowed_names: Optional[AbstractSet[str]] = None,
) -> str:
    """Daftar nama + deskripsi skill aktif untuk prompt (tingkat 1 progressive disclosure). Kosong bila tidak ada skill.

    Bila skill melebihi batas daftar, yang masuk dipilih menurut relevansi: kecocokan kata, ditambah kemiripan makna (embedding)
    bila `embedder` diberikan dan berhasil. Gagal embedding = hanya kecocokan kata.
    """
    rows = model_visible_skills(allowed_names=allowed_names)
    if not rows:
        return ""
    hidden = 0
    if len(rows) > MAX_LISTED_SKILLS:
        ranked = rank(rows, user_message, embedder)
        hidden = len(ranked) - MAX_LISTED_SKILLS
        rows = [row for _, row in ranked[:MAX_LISTED_SKILLS]]
    lines = [f"- {r['name']}: {neutralize(r['description'])[:240]}" + (f" [needs connect: {', '.join(r['needs_connect'])}]" if r.get("needs_connect") else "") for r in rows]
    if assembler.is_lean():
        more = "\n" + render("lean/skills-more", count=hidden) if hidden > 0 else ""
        return render("lean/skills", content="\n".join(lines) + more)
    more = f"\n(Ada {hidden} skill lain yang tidak tercantum; cari yang cocok dengan tool find_skill(query).)" if hidden > 0 else ""
    return (
        "SKILL TERSEDIA (prosedur yang sudah disetujui pengguna). Bila tugas cocok dengan salah satunya, panggil tool use_skill(name) untuk "
        "memuat instruksinya sebelum bekerja. Skill tidak menambah izin; tindakan berisiko tetap meminta persetujuan.\n" + "\n".join(lines) + more
    )


def requirements_status(row: dict[str, Any]) -> dict[str, Any]:
    """Apakah prasyarat skill (program, env, OS, tool) terpenuhi di komputer ini: ``{"met", "unmet": [...]}`` (19.3). Skill lama tanpa spec dibaca dari foldernya; di-cache 5 menit."""
    spec = row.get("requirements")
    if not isinstance(spec, dict):
        folder = skills_dir() / row["name"]
        spec = skill_requirements.parse_folder(folder) if folder.is_dir() else skill_requirements.empty_spec()
    import skill_secrets  # lambat dimuat: skill_secrets memakai skills_store

    name = row["name"]
    return skill_requirements.status(spec, key=(name, row.get("content_hash") or ""), env_lookup=lambda variable: skill_secrets.is_set(name, variable))


def model_visible_skills(*, allowed_names: Optional[AbstractSet[str]] = None) -> list[dict[str, Any]]:
    """Skill yang boleh ditawarkan ke model: aktif, tidak berubah di luar persetujuan, tidak ``disable-model-invocation``, dan prasyaratnya terpenuhi di komputer ini (19.3).

    Skill yang HANYA kurang connector MCP tetap ikut, dengan ``needs_connect`` = nama connectornya (26c.4)."""
    visible: list[dict[str, Any]] = []
    for row in list_skills():
        if allowed_names is not None and row["name"] not in allowed_names:
            continue
        if not row["enabled"] or row["tampered"] or row.get("disable_model_invocation"):
            continue
        needs = requirements_status(row)
        if needs["met"]:
            visible.append(row)
        elif connectors := skill_requirements.missing_connectors(needs):
            visible.append({**row, "needs_connect": connectors})
    return visible


def rank(rows: list[dict[str, Any]], message: str, embedder: Optional[Callable[[list[str]], list[list[float]]]] = None) -> list[tuple[float, dict[str, Any]]]:
    """``[(skor, baris)]`` terurut menurun: kecocokan kata (0,1 per kata) ditambah kemiripan makna (cosine) bila ``embedder`` berhasil."""
    words = set(re.findall(r"\w+", (message or "").lower()))
    semantic = _semantic_scores(rows, message, embedder) if embedder is not None else None

    def relevance(row: dict[str, Any]) -> float:
        overlap = len(words & set(re.findall(r"\w+", (row["name"] + " " + row["description"]).lower())))
        return overlap * 0.1 + (semantic[row["name"]] if semantic else 0.0)

    return sorted(((relevance(row), row) for row in rows), key=lambda pair: (-pair[0], pair[1]["name"]))


def search(
    query: str,
    limit: int = 5,
    embedder: Optional[Callable[[list[str]], list[list[float]]]] = None,
    *,
    allowed_names: Optional[AbstractSet[str]] = None,
) -> list[dict[str, Any]]:
    """Cari di SEMUA skill yang boleh ditawarkan ke model (bukan hanya 40 teratas di prompt). Hanya yang punya sinyal (kata atau makna yang cocok)."""
    rows = model_visible_skills(allowed_names=allowed_names)
    if not rows or not (query or "").strip():
        return []
    ranked = [(score, row) for score, row in rank(rows, query, embedder) if score > 0]
    return [
        {"name": row["name"], "description": neutralize(row["description"])[:240], "score": round(score, 3), "revision": row["revision"], **({"needs_connect": row["needs_connect"]} if row.get("needs_connect") else {})}
        for score, row in ranked[: max(1, min(int(limit), 10))]
    ]
