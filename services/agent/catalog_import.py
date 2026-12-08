"""Impor massal skill dari repo git ke antrean katalog (15.9-e) dan persetujuannya oleh pemilik.

Alur: ``scan_repo`` meng-clone dangkal repo ``https://``, menemukan setiap folder ber-``SKILL.md`` (maks 50), memvalidasinya (importer toleran 15.9-a, pemeriksaan kredensial),
menilai skripnya (``static_scan``) dan mencatat satu baris ``catalog_items`` berstatus ``queued`` per skill, lengkap dengan SALINAN isi yang dinilai
(``<data>/catalog-cache/<id>``). Tidak ada yang aktif. ``approve`` (hanya pengguna, lewat UI) memasang tepat salinan itu (hash dicocokkan dengan yang dinilai) lewat ``skills_store.stage`` +
``approve`` dan menandai item ``approved`` (ini yang membuka jaringan sandbox bila skill mendeklarasikan host, lihat ``skill_sandbox``). Tanpa penilai Claude: gerbangnya adalah
analisis statis, validasi, dan keputusan pemilik yang melihat risikonya. Batas: ``MAX_QUEUED`` item antre; kuota harian (``MAX_IMPORTS_PER_DAY``) bawaannya 0 = tanpa batas.
"""

from __future__ import annotations

import json
import re
import tempfile
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

import osv_check
import skill_format
import skills_store
from store import audit, catalog, db

MAX_SKILLS_PER_REPO = 50
MAX_IMPORTS_PER_DAY = 0  # 0 = tanpa batas (keputusan pemilik 2026-10-30); isi angka positif untuk membatasi impor repo per 24 jam
MAX_QUEUED = 200
_approve_lock = threading.Lock()
MAX_DEPTH = 5
MAX_VIEW_CHARS = 20_000
MCP_DEFINITION = "mcp.json"  # definisi server MCP terkurasi di salinan yang dinilai (19.2)
SKIP_DIRS = {"node_modules", "__pycache__", "venv", ".venv"}


class CatalogError(ValueError):
    """Operasi katalog ditolak (kuota, status, integritas)."""

    def __init__(self, message: str, *, code: Optional[str] = None) -> None:
        super().__init__(message)
        self.code = code


class CatalogNotFound(CatalogError):
    """Item katalog tidak ada (router memetakannya ke 404)."""


_ITEM_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def cache_root() -> Path:
    return db.data_dir() / "catalog-cache"


def cache_dir(item_id: str) -> Path:
    """Folder salinan sebuah item. Id HARUS berbentuk uuid: id mentah dari URL (``..``) tidak boleh menjadi bagian jalur yang dihapus."""
    if not _ITEM_ID.match(item_id or ""):
        raise CatalogNotFound("There is no such catalog item.")
    return cache_root() / item_id


CURATED_MAX_PER_DAY = 0  # 0 = tanpa batas; terpisah dari impor repo sembarang bila suatu saat diisi
CURATED_SUMMARY_PREFIX = "terkurasi "


def _imports_today(curated: bool = False) -> int:
    """Jumlah pemasangan 24 jam terakhir: impor repo sembarang (``curated=False``) atau item katalog terkurasi (``curated=True``) dihitung terpisah."""
    cutoff = db.now_iso(-86400)  # format yang sama dengan created_at di audit (21.6-6c, D2-30)
    return sum(
        1
        for row in audit.recent(500, "catalog_import")
        if row.get("decision") == "executed"
        and (row.get("created_at") or "") >= cutoff
        and str(row.get("summary") or "").startswith(CURATED_SUMMARY_PREFIX) == curated
    )


def _skill_folders(base: Path) -> tuple[list[Path], bool]:
    """Folder ber-SKILL.md di bawah ``base`` (urut, tanpa folder tersembunyi, node_modules, atau tautan) dan apakah daftarnya dipotong."""
    found: list[Path] = []
    for marker in sorted(base.rglob(skill_format.SKILL_FILE)):
        relative = marker.relative_to(base).parts[:-1]
        if marker.is_symlink() or len(relative) > MAX_DEPTH or any(part.startswith(".") or part in SKIP_DIRS for part in relative):
            continue
        found.append(marker.parent)
    return found[:MAX_SKILLS_PER_REPO], len(found) > MAX_SKILLS_PER_REPO


def summary(item: dict[str, Any]) -> dict[str, Any]:
    """Bentuk ringkas item untuk daftar/UI (tanpa temuan baris per baris)."""
    keys = ("id", "kind", "name", "source", "url", "subdir", "commit_sha", "license", "tree_hash", "risk", "categories", "runtimes", "env_names", "api_hosts", "has_scripts", "summary", "review_status", "image", "created_at", "updated_at")
    return {**{key: item.get(key) for key in keys}, "auto_approved": bool(item.get("auto_approved")), "install_as": item.get("install_as")}


def queue_skill_folders(base: Path, scratch_path: Path, *, source: str, url: str, subdir: Optional[str], commit: str) -> tuple[list[dict[str, Any]], list[dict[str, str]], bool]:
    """Temukan skill di bawah ``base``, validasi, nilai, dan antrekan (status ``queued``). Gerbang SAMA untuk repo git dan folder agent lain (15.8-e)."""
    queued: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []
    folders, truncated = _skill_folders(base)
    for number, folder in enumerate(folders):
        relative = folder.relative_to(base).as_posix()
        where = "/".join(part for part in (subdir, "" if relative == "." else relative) if part) or "."
        try:
            name = skills_store._declared_name(folder)
        except skills_store.SkillError as exc:
            skipped.append({"path": where, "code": "name_invalid", "message": str(exc)})
            continue
        links = skills_store.find_links(folder)
        if links:  # sebelum menyalin: penyalinan bisa mengikuti tautan ke berkas di luar repo
            skipped.append({"path": where, "code": "link_not_allowed", "message": "symlinks and junctions are not allowed: " + ", ".join(links[:3])})
            continue
        staging = scratch_path / "validate" / str(number) / name
        skills_store._copy_tree(folder, staging)
        report = skill_format.validate_skill_dir(staging)
        if not report.ok:
            skipped.append({"path": where, "code": (report.errors[0].split(":", 1)[0] if report.errors else "invalid"), "message": "; ".join(report.errors[:2])})
            continue
        if len(catalog.list_items(status="queued", limit=MAX_QUEUED + 1)) >= MAX_QUEUED and catalog.by_hash("skill", report.tree_hash) is None:
            skipped.append({"path": where, "code": "queue_full", "message": f"The catalog already has {MAX_QUEUED} items waiting for review."})  # batas dicek per item, bukan sekali (D2-30)
            continue
        item = catalog.record(
            "skill", name, staging, source=source, url=url, subdir=where, commit_sha=commit, license=report.license, tree_hash=report.tree_hash, requested_tools=report.requested_tools
        )
        if item["review_status"] == "new":
            catalog.set_review_status(item["id"], "queued")
            item = catalog.get(item["id"]) or item
        if item["review_status"] == "queued":
            cache = cache_dir(item["id"])
            if not cache.exists() or skill_format.tree_hash(cache) != item["tree_hash"]:
                skills_store._copy_tree(staging, cache)  # salinan parsial/rusak diperbaiki
        item["warnings"] = report.warnings
        queued.append(item)
    return queued, skipped, truncated


def check_quota(curated: bool = False) -> None:
    """Batas antrean, plus kuota per 24 jam bila diisi. Bawaannya TANPA batas harian (``MAX_IMPORTS_PER_DAY`` dan ``CURATED_MAX_PER_DAY`` = 0, keputusan pemilik 2026-10-30);
    bila salah satunya diisi angka positif, impor repo sembarang dan item terkurasi dihitung terpisah. Batas ``MAX_QUEUED`` item yang menunggu tinjauan tetap berlaku."""
    if curated:
        if CURATED_MAX_PER_DAY > 0 and _imports_today(curated=True) >= CURATED_MAX_PER_DAY:
            raise CatalogError(f"At most {CURATED_MAX_PER_DAY} catalog items can be installed per 24 hours.")
    elif MAX_IMPORTS_PER_DAY > 0 and _imports_today() >= MAX_IMPORTS_PER_DAY:
        raise CatalogError(f"At most {MAX_IMPORTS_PER_DAY} repository imports are allowed per 24 hours.")
    if len(catalog.list_items(status="queued", limit=MAX_QUEUED + 1)) >= MAX_QUEUED:
        raise CatalogError(f"The catalog already has {MAX_QUEUED} items waiting for review. Approve or reject some first.")


def scan_repo(url: str, subdir: Optional[str] = None, runner: Any = None) -> dict[str, Any]:
    """Clone, pindai, dan antrekan skill dari repo. Mengembalikan ``{repo, commit, queued, skipped, truncated}``; ``CatalogError``/``SkillError`` bila ditolak."""
    check_quota()
    with tempfile.TemporaryDirectory(prefix="works-catalog-") as scratch:
        scratch_path = Path(scratch)
        base, commit = skills_store.clone_git(url, scratch_path, subdir, runner or skills_store._git_runner)
        queued, skipped, truncated = queue_skill_folders(base, scratch_path, source="git", url=url, subdir=subdir, commit=commit)
    audit.record("catalog_import", "admin", "executed", summary=f"{len(queued)} diantrekan, {len(skipped)} dilewati", detail={"url": url, "commit": commit[:12], "queued": len(queued), "skipped": len(skipped)}, actor="user")
    return {"repo": url, "commit": commit, "queued": [{**summary(item), "warnings": item.get("warnings", [])} for item in queued], "skipped": skipped, "truncated": truncated}


def detail(item_id: str) -> Optional[dict[str, Any]]:
    """Item + isi yang akan dipasang (SKILL.md terpotong dan daftar berkas dari salinan yang dinilai) + temuan skrip."""
    item = catalog.get(item_id)
    if item is None:
        return None
    folder = cache_dir(item_id)
    content: Optional[str] = None
    files: list[dict[str, Any]] = []
    if folder.is_dir():
        files = [{"path": p.relative_to(folder).as_posix(), "size": p.stat().st_size} for p in sorted(folder.rglob("*")) if p.is_file()][: skills_store.MAX_VIEW_FILES]
        skill_file = folder / skill_format.SKILL_FILE
        if not skill_file.is_file():
            skill_file = folder / MCP_DEFINITION  # item MCP terkurasi: yang ditinjau adalah definisi servernya
        if skill_file.is_file():
            content = skill_file.read_text(encoding="utf-8", errors="replace")[:MAX_VIEW_CHARS]
    planned, problem = plan_install_name(item) if item["kind"] == "skill" else (item["name"], None)
    existing = skills_store.get(planned) if item["kind"] == "skill" else None
    return {
        **item,
        "content": content,
        "files": files,
        "installed_revision": existing["revision"] if existing else None,
        "will_install_as": planned if planned != item["name"] else None,
        "install_problem": problem,
    }


def _approve_mcp(item: dict[str, Any], *, actor: str = "user", connect: bool = True) -> dict[str, Any]:
    """Daftarkan lalu setujui server MCP dari definisi yang dinilai (jalur yang sama dengan ``POST /api/mcp/servers`` + ``/approve``: ``trust=ask``, versi dan perintah dipin).

    ``connect=False`` (persetujuan otomatis) hanya mendaftarkan: server tersambung ketika pemilik menyalakannya, supaya puluhan server tidak berjalan sekaligus."""
    import curated_catalog
    import mcp_manager
    from store import mcp as mcp_store

    folder = cache_dir(item["id"])
    try:
        definition = json.loads((folder / MCP_DEFINITION).read_text(encoding="utf-8"))
        rebuilt = {**definition, "kind": "mcp", "requires": {"env": (definition.get("requires") or {}).get("env", [])}}
    except (OSError, ValueError, AttributeError):
        raise CatalogError("The reviewed MCP definition is gone. Install it from the recommended list again.") from None
    if curated_catalog.manifest_hash(rebuilt) != item["tree_hash"]:
        raise CatalogError("The reviewed MCP definition changed after it was assessed; it was not installed.")
    try:
        server_id = str(definition["id"])
        transport = definition["transport"]
    except (KeyError, TypeError):
        raise CatalogError("The reviewed MCP definition is incomplete. Install it from the recommended list again.") from None
    if mcp_store.get(server_id) is not None:
        raise CatalogError(f"An MCP server named '{server_id}' already exists. Remove it first, or approve this one under another name in Settings.")
    try:
        mcp_store.add_server(server_id, transport, command=definition.get("command"), args=definition.get("args") or [], url=definition.get("url"), env_refs={}, trust="ask", auth=definition.get("auth") or "none")
    except ValueError as exc:
        raise CatalogError(f"The MCP server could not be registered: {exc}") from None
    advisory = osv_check.check(definition.get("command"), definition.get("args") or []) if transport == "stdio" else osv_check.check(None, [])
    audit.record_quietly(f"mcp:{server_id}", "admin", osv_check.audit_decision(advisory), summary=osv_check.audit_summary(advisory), detail=osv_check.audit_detail(advisory), actor=actor)
    if advisory["status"] == "malware":  # K-13: MAL- selalu menolak, juga untuk persetujuan otomatis
        mcp_store.delete(server_id)
        raise CatalogError("This package version is reported as malware, so Works did not install it.", code="package_malware")
    try:
        mcp_store.set_status(server_id, "approved")
        audit.record(f"mcp:{server_id}", "admin", "approved", summary="setujui pemasangan server MCP dari katalog" + ("" if actor == "user" else " (otomatis oleh kebijakan)"), detail={"risk": item["risk"], "hash": item["tree_hash"][:16]}, actor=actor)
        connected = mcp_manager.manager.connect(server_id) if connect else False
        catalog.set_review_status(item["id"], "approved")
    except BaseException:
        mcp_store.delete(server_id)  # jangan tinggalkan server terdaftar tanpa baris katalog yang selesai: percobaan berikutnya bentrok "already exists" (D2-22)
        raise
    skills_store._rmtree(folder)
    return {**(catalog.get(item["id"]) or item), "connected": connected}


def _owner_slug(url: Optional[str]) -> str:
    match = re.match(r"^https://[^/]+/([^/]+)/", (url or "").rstrip("/") + "/")
    slug = re.sub(r"[^a-z0-9]+", "-", (match.group(1) if match else "catalog").lower()).strip("-")
    return slug or "catalog"


def _same_origin(existing: dict[str, Any], item: dict[str, Any]) -> bool:
    """Skill terpasang berasal dari item ini (isi sama, atau asalnya repo yang sama): memasangnya lagi adalah pembaruan, bukan bentrok."""
    content_hash = existing.get("content_hash")
    if content_hash and content_hash in (item.get("tree_hash"), item.get("installed_hash")):
        return True
    origin = existing.get("origin") or ""
    if not (item.get("url") and origin.startswith(str(item["url"]).rstrip("/") + "@")):
        return False
    return not _other_folder_installed(existing, item)  # repo yang sama tetapi folder lain bukan pembaruan (21.6-6c, D2-21)


def _other_folder_installed(existing: dict[str, Any], item: dict[str, Any]) -> bool:
    """Skill terpasang berasal dari folder LAIN di repo yang sama (menurut baris katalog yang disetujui)?"""
    name = existing.get("name")
    wanted = item.get("subdir") or ""
    rows = db.rows(
        "SELECT subdir FROM catalog_items WHERE kind = 'skill' AND review_status = 'approved' AND url = ? AND (install_as = ? OR (install_as IS NULL AND name = ?))",
        (item.get("url"), name, name),
    )
    return bool(rows) and all((row.get("subdir") or "") != wanted for row in rows)


def plan_install_name(item: dict[str, Any]) -> tuple[str, Optional[str]]:
    """Nama terpasang sebuah skill katalog: nama aslinya; ``install_as`` dari manifes bila ada; atau awalan pemilik repo (``anthropics-skill-creator``) bila nama itu sudah dipakai
    skill dari sumber lain. Mengembalikan ``(nama, masalah)``; ``masalah`` berisi alasan bila tidak ada nama yang bebas. Skill yang sudah ada tidak pernah ditimpa oleh sumber lain."""
    base = item["name"]
    explicit = item.get("install_as")
    first = explicit or base
    existing = skills_store.get(first)
    if existing is None or _same_origin(existing, item):
        return first, None
    if explicit:
        return first, f"A skill named '{first}' from another source is already installed."
    alias = f"{_owner_slug(item.get('url'))}-{base}"[:64].rstrip("-")
    if not skill_format.valid_name(alias):
        return alias, f"A skill named '{base}' is already installed and no other install name is available."
    other = skills_store.get(alias)
    if other is None or _same_origin(other, item):
        return alias, None
    return alias, f"Skills named '{base}' and '{alias}' are both already installed from other sources."


def approve(item_id: str, *, actor: str = "user", connect: bool = True) -> dict[str, Any]:
    """Pasang tepat salinan yang dinilai dan tandai ``approved``. Skill dan server MCP; hanya dari ``new``/``queued``. ``actor``/``connect`` dipakai persetujuan otomatis (``auto_approve``): audit mencatat pelakunya.
    Plugin tidak disetujui di sini: satu-satunya kartunya ada di Plugins & skills (usulan plugin), dan baris ini mengikuti keputusannya."""
    item = catalog.get(item_id)
    if item is None:
        raise CatalogNotFound("There is no such catalog item.")
    if item["kind"] == "plugin":
        raise CatalogError("Approve this plugin in Plugins & skills; this row follows that decision.")
    if item["review_status"] not in ("new", "queued"):
        raise CatalogError(f"This item is already {item['review_status']}.")
    with _approve_lock:  # satu persetujuan pada satu waktu; status dibaca ulang di dalam kunci (21.6-6c, D2-23)
        item = catalog.get(item_id)
        if item is None or item["review_status"] not in ("new", "queued"):
            raise CatalogError(f"This item is already {(item or {}).get('review_status', 'gone')}.")
        return _approve_locked(item, item_id, actor=actor, connect=connect)


def _approve_locked(item: dict[str, Any], item_id: str, *, actor: str, connect: bool) -> dict[str, Any]:
    if item["kind"] == "mcp":
        return _approve_mcp(item, actor=actor, connect=connect)
    folder = cache_dir(item_id)
    if not folder.is_dir():
        raise CatalogError("The reviewed copy is gone. Import the repository again.")
    if skill_format.tree_hash(folder) != item["tree_hash"]:
        raise CatalogError("The reviewed copy changed after it was assessed; it was not installed.")
    install_name, problem = plan_install_name(item)
    if problem:
        raise CatalogError(problem)
    source = "git" if item.get("source") == "git" else "folder"
    origin = f"{item['url']}@{item['commit_sha']}" if item.get("commit_sha") else item.get("url")
    if install_name != item["name"]:
        result = skills_store.stage_as(folder, install_name, source=source, origin=origin)
    else:
        result = skills_store.stage(folder, source=source, origin=origin)
    if not result["ok"]:
        raise CatalogError("The skill did not pass validation: " + "; ".join((result.get("report") or {}).get("errors", [])[:2]))
    if not result.get("unchanged"):
        skills_store.approve(install_name, actor=actor)
    aliased = install_name != item["name"]
    catalog.set_install(item_id, install_name if aliased else None, (result.get("report") or {}).get("tree_hash") if aliased else None)
    catalog.set_review_status(item_id, "approved")
    skills_store._rmtree(folder)
    audit.record(f"skill:{install_name}", "admin", "approved", summary="setujui dari katalog" + ("" if actor == "user" else " (otomatis oleh kebijakan)"), detail={"risk": item["risk"], "hash": item["tree_hash"][:16]}, actor=actor)
    return catalog.get(item_id) or item


def reject(item_id: str) -> dict[str, Any]:
    item = catalog.get(item_id)
    if item is None:
        raise CatalogNotFound("There is no such catalog item.")
    if item["review_status"] == "approved":
        raise CatalogError("An approved item is removed by deleting the skill, server, or plugin.")
    if item["kind"] == "plugin":
        import plugin_store

        plugin_store.reject(item["name"])  # usulan plugin ikut dibatalkan; baris ini diikutkan lewat catalog.set_status_by_hash
    catalog.set_review_status(item_id, "rejected")
    skills_store._rmtree(cache_dir(item_id))
    return catalog.get(item_id) or item


def remove(item_id: str) -> bool:
    if catalog.get(item_id) is None:  # tidak ada = tidak ada yang dihapus (juga tidak menyentuh disk)
        return False
    skills_store._rmtree(cache_dir(item_id))
    return catalog.delete(item_id)
