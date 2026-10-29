"""Katalog terkurasi (Fase 19.1): daftar skill/MCP/plugin pihak ketiga yang dipin ke SHA dan hash isi, lalu diantrekan lewat gerbang katalog yang sudah ada.

Manifes ``catalog/curated.json`` ikut installer. Ia hanya daftar: isi item TIDAK disalin ke repo. ``install`` mengambil tepat ``commit_sha`` dari repo asal, mencocokkan ``tree_hash``
(salah satu = ``curated_hash_mismatch`` dan tidak ada yang diantre), lalu memakai ``catalog_import.queue_skill_folders`` yang sama dengan impor repo: ``static_scan``, validasi, dan baris
``catalog_items`` berstatus ``queued``. Tidak ada yang aktif sebelum pemilik menekan Approve. Kebijakan isi: docs/design/katalog-kurasi.md. Agent tidak punya tool untuk memanggil ini.
"""

from __future__ import annotations

import json
import re
import tempfile
from pathlib import Path
from typing import Any, Optional

import catalog_import
import skill_format
import skills_store
from store import audit, catalog

MANIFEST = Path(__file__).resolve().parent / "catalog" / "curated.json"
MANIFEST_VERSION = 1
KINDS = ("skill", "mcp", "plugin")
INSTALLABLE_KINDS = ("skill",)  # MCP dan plugin menyusul di 19.2
LICENSES = frozenset({"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "CC0-1.0", "Unlicense"})
TIERS = (1, 2, 3)
WINDOWS = ("ok", "needs_bins", "unsupported")
REQUIRES_KEYS = ("bins", "env", "os")
ENTRY_KEYS = frozenset({"id", "kind", "repo", "path", "commit_sha", "tree_hash", "license", "tier", "windows", "requires", "install_hints", "api_hosts", "summary", "transport", "command", "args", "url", "auth"})
REQUIRED_KEYS = ("id", "kind", "repo", "path", "commit_sha", "tree_hash", "license", "tier", "windows")
PUBLIC_KEYS = ("id", "kind", "repo", "path", "commit_sha", "license", "tier", "windows", "requires", "install_hints", "api_hosts", "summary", "transport")

_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_SHA = re.compile(r"^[0-9a-f]{40}$")
_HASH = re.compile(r"^[0-9a-f]{64}$")
_REPO = re.compile(r"^https://[^\s/@]+/[^\s@]+$")
_HOST = re.compile(r"^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")
_FLOATING = re.compile(r"(^|[@=<>~^ ])(latest|next|canary|\*)$|[<>~^]|\|\|", re.IGNORECASE)
_PINNED = re.compile(r"(@|==)\d+\.\d+\.\d+")
_LAUNCHERS = {"npx", "npx.cmd", "uvx", "uvx.exe"}


class CuratedError(ValueError):
    """Manifes atau pemasangan item terkurasi ditolak. ``code`` dipetakan router ke status HTTP."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _fail(entry_id: str, message: str) -> CuratedError:
    return CuratedError("curated_manifest_invalid", f"Curated catalog item '{entry_id}': {message}")


def _strings(entry_id: str, value: Any, label: str) -> list[str]:
    if not isinstance(value, list) or any(not isinstance(item, str) or not item.strip() for item in value):
        raise _fail(entry_id, f"{label} must be a list of non-empty strings.")
    return [item.strip() for item in value]


def _validate_mcp(entry_id: str, raw: dict[str, Any]) -> None:
    transport = raw.get("transport")
    if transport == "http":
        url = raw.get("url")
        if not isinstance(url, str) or not url.startswith("https://"):
            raise _fail(entry_id, "an http MCP server needs an https url.")
        return
    if transport != "stdio":
        raise _fail(entry_id, "transport must be 'stdio' or 'http'.")
    command, args = raw.get("command"), _strings(entry_id, raw.get("args", []), "args")
    if not isinstance(command, str) or not command.strip():
        raise _fail(entry_id, "a stdio MCP server needs a command.")
    if any(_FLOATING.search(arg) for arg in args):
        raise _fail(entry_id, "floating versions (latest, ranges) are not allowed; pin an exact version.")
    if command.strip().lower() in _LAUNCHERS and not any(_PINNED.search(arg) for arg in args):
        raise _fail(entry_id, "npx/uvx packages must pin an exact version (name@1.2.3 or name==1.2.3).")


def validate_entry(raw: Any) -> dict[str, Any]:
    """Periksa satu item manifes dan kembalikan salinan yang dinormalkan; ``CuratedError`` bila ada yang salah."""
    if not isinstance(raw, dict):
        raise CuratedError("curated_manifest_invalid", "Each curated catalog item must be an object.")
    entry_id = str(raw.get("id") or "?")
    unknown = sorted(set(raw) - ENTRY_KEYS)
    if unknown:
        raise _fail(entry_id, "unknown fields: " + ", ".join(unknown))
    missing = [key for key in REQUIRED_KEYS if key not in raw]
    if missing:
        raise _fail(entry_id, "missing fields: " + ", ".join(missing))
    if not isinstance(raw["id"], str) or not _ID.match(raw["id"]):
        raise _fail(entry_id, "id must be lowercase letters, digits and hyphens.")
    if raw["kind"] not in KINDS:
        raise _fail(entry_id, "kind must be skill, mcp or plugin.")
    if not isinstance(raw["repo"], str) or not _REPO.match(raw["repo"]):
        raise _fail(entry_id, "repo must be an https:// URL without credentials.")
    path = raw["path"]
    if not isinstance(path, str) or path.startswith(("/", "\\")) or ".." in Path(path).parts or "\\" in path:
        raise _fail(entry_id, "path must be a relative folder inside the repository.")
    if not isinstance(raw["commit_sha"], str) or not _SHA.match(raw["commit_sha"]):
        raise _fail(entry_id, "commit_sha must be a full 40-character lowercase SHA (no branches or tags).")
    if not isinstance(raw["tree_hash"], str) or not _HASH.match(raw["tree_hash"]):
        raise _fail(entry_id, "tree_hash must be a 64-character lowercase SHA-256.")
    if raw["license"] not in LICENSES:
        raise _fail(entry_id, "license must be one of " + ", ".join(sorted(LICENSES)) + ".")
    if raw["tier"] not in TIERS or isinstance(raw["tier"], bool):
        raise _fail(entry_id, "tier must be 1, 2 or 3.")
    if raw["windows"] not in WINDOWS:
        raise _fail(entry_id, "windows must be ok, needs_bins or unsupported.")
    requires = raw.get("requires", {})
    if not isinstance(requires, dict) or set(requires) - set(REQUIRES_KEYS):
        raise _fail(entry_id, "requires may only contain bins, env and os.")
    hints = raw.get("install_hints", {})
    if not isinstance(hints, dict) or any(not isinstance(k, str) or not isinstance(v, str) for k, v in hints.items()):
        raise _fail(entry_id, "install_hints must map a program name to a command text.")
    hosts = [host.lower() for host in _strings(entry_id, raw.get("api_hosts", []), "api_hosts")]
    if any(not _HOST.match(host) for host in hosts):
        raise _fail(entry_id, "api_hosts must be host names.")
    if raw["kind"] == "mcp":
        _validate_mcp(entry_id, raw)
    return {**raw, "requires": {key: _strings(entry_id, requires.get(key, []), f"requires.{key}") for key in REQUIRES_KEYS}, "install_hints": dict(hints), "api_hosts": hosts, "path": path.strip("/")}


def load(path: Optional[Path] = None) -> list[dict[str, Any]]:
    """Baca dan periksa seluruh manifes. Satu item salah = seluruh manifes ditolak (daftar kepercayaan tidak boleh setengah rusak)."""
    target = Path(path) if path is not None else MANIFEST
    try:
        document = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise CuratedError("curated_manifest_invalid", "The curated catalog manifest could not be read.") from None
    if not isinstance(document, dict) or document.get("version") != MANIFEST_VERSION or not isinstance(document.get("items"), list):
        raise CuratedError("curated_manifest_invalid", f"The curated catalog manifest must be an object with version {MANIFEST_VERSION} and an items list.")
    items: list[dict[str, Any]] = []
    seen: set[str] = set()
    for raw in document["items"]:
        entry = validate_entry(raw)
        if entry["id"] in seen:
            raise _fail(entry["id"], "the id appears more than once.")
        seen.add(entry["id"])
        items.append(entry)
    return items


def state_of(entry: dict[str, Any]) -> str:
    """``available`` bila belum pernah diantre; selain itu status baris katalog dengan hash isi yang sama (``queued``/``approved``/``rejected``/``new``)."""
    row = catalog.by_hash(entry["kind"], entry["tree_hash"])
    return row["review_status"] if row else "available"


def listing(items: Optional[list[dict[str, Any]]] = None) -> list[dict[str, Any]]:
    """Bentuk untuk UI: kolom publik + status pemasangan + apakah jenisnya sudah bisa dipasang."""
    return [{**{key: entry.get(key) for key in PUBLIC_KEYS}, "state": state_of(entry), "installable": entry["kind"] in INSTALLABLE_KINDS} for entry in (load() if items is None else items)]


def find(entry_id: str, items: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    for entry in load() if items is None else items:
        if entry["id"] == entry_id:
            return entry
    raise CuratedError("curated_item_not_found", "There is no such curated catalog item.")


def install(entry_id: str, runner: Any = None, items: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    """Ambil tepat SHA yang dipin, cocokkan ``tree_hash``, lalu antrekan (``queued``). Tidak ada yang aktif. Mengembalikan ``{entry, commit, queued, skipped}``."""
    entry = find(entry_id, items)
    if entry["kind"] not in INSTALLABLE_KINDS:
        raise CuratedError("curated_kind_unsupported", f"Installing a {entry['kind']} from the catalog is not available yet.")
    catalog_import.check_quota()
    with tempfile.TemporaryDirectory(prefix="works-curated-") as scratch:
        scratch_path = Path(scratch)
        base, commit = skills_store.clone_git(entry["repo"], scratch_path, entry["path"] or None, runner or skills_store._git_runner, commit=entry["commit_sha"])
        if not (base / skill_format.SKILL_FILE).is_file():
            raise CuratedError("curated_skill_missing", "The pinned folder does not contain a SKILL.md.")
        links = skills_store.find_links(base)
        if links:
            raise CuratedError("curated_link_not_allowed", "symlinks and junctions are not allowed: " + ", ".join(links[:3]))
        pinned = scratch_path / "pinned"
        skills_store._copy_tree(base, pinned)  # tanpa .git, supaya hash sama dengan yang dihitung di manifes
        if skill_format.tree_hash(pinned) != entry["tree_hash"]:
            raise CuratedError("curated_hash_mismatch", "The content at the pinned commit does not match the reviewed hash; nothing was queued.")
        queued, skipped, _truncated = catalog_import.queue_skill_folders(pinned, scratch_path, source="git", url=entry["repo"], subdir=entry["path"] or None, commit=commit)
    audit.record("catalog_import", "admin", "executed", summary=f"terkurasi {entry['id']}: {len(queued)} diantrekan", detail={"curated": entry["id"], "commit": commit[:12], "queued": len(queued), "skipped": len(skipped)}, actor="user")
    if not queued:
        reason = skipped[0]["message"] if skipped else "the skill did not pass validation"
        raise CuratedError("curated_skill_invalid", f"The skill was not queued: {reason}")
    return {"entry": {key: entry.get(key) for key in PUBLIC_KEYS}, "commit": commit, "queued": [{**catalog_import.summary(item), "warnings": item.get("warnings", [])} for item in queued], "skipped": skipped}
