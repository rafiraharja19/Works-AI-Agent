"""Katalog terkurasi (Fase 19.1-19.2): daftar skill/MCP/plugin pihak ketiga yang dipin ke SHA dan hash isi, lalu diantrekan lewat gerbang katalog yang sudah ada.

Manifes ``catalog/curated.json`` ikut installer. Ia hanya daftar: isi item TIDAK disalin ke repo. ``install`` mengambil tepat ``commit_sha`` dari repo asal dan mencocokkan ``tree_hash``
(tidak cocok = ``curated_hash_mismatch`` dan tidak ada yang diantre). Tidak ada yang aktif sebelum pemilik menyetujui:

* **skill**: ``catalog_import.queue_skill_folders`` (``static_scan``, validasi, salinan yang dinilai, status ``queued``), disetujui di layar Catalog.
* **mcp**: tanpa folder; ``tree_hash`` = hash definisi server (``manifest_hash``). Definisi disimpan sebagai ``mcp.json`` di salinan yang dinilai; Approve di Catalog mendaftarkan server
  (``mcp_store.add_server``, ``trust=ask``, versi dipin) lalu menyetujuinya seperti ``POST /api/mcp/servers/{id}/approve``. Risiko minimal ``medium`` (menjalankan kode lokal atau sambungan jaringan).
* **plugin**: dimasukkan ke antrean usulan plugin (``plugin_store.stage``) SAJA; satu-satunya kartu persetujuannya ada di Plugins & skills. Baris Catalog hanya mencerminkan keputusannya.

Kebijakan isi: docs/design/katalog-kurasi.md. Agent tidak punya tool untuk memanggil ini.
"""

from __future__ import annotations

import hashlib
import json
import re
import tempfile
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlsplit

import catalog_import
import mcp_pin
import plugin_store
import skill_format
import skill_requirements
import skills_store
from store import audit, catalog

MANIFEST = Path(__file__).resolve().parent / "catalog" / "curated.json"
MANIFEST_VERSION = 1
KINDS = ("skill", "mcp", "plugin")
INSTALLABLE_KINDS = KINDS
LICENSES = frozenset({"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "CC0-1.0", "Unlicense"})
TIERS = (1, 2, 3)
_TOOL_NAME = re.compile(r"^[A-Za-z0-9_.\-]{1,80}$")
WINDOWS = ("ok", "needs_bins", "unsupported")
REQUIRES_KEYS = ("bins", "env", "os")
MCP_KEYS = frozenset({"transport", "command", "args", "url", "auth", "read_tools"})
ENTRY_KEYS = frozenset({"id", "kind", "repo", "path", "commit_sha", "tree_hash", "license", "tier", "windows", "requires", "install_hints", "api_hosts", "summary", "suggested_profiles", "install_as"}) | MCP_KEYS
REQUIRED_KEYS = ("id", "kind", "repo", "path", "commit_sha", "tree_hash", "license", "tier", "windows")
PUBLIC_KEYS = ("read_tools", "id", "kind", "repo", "path", "commit_sha", "license", "tier", "windows", "requires", "install_hints", "api_hosts", "summary", "suggested_profiles", "transport")

_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_MCP_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")  # sama dengan registri server MCP (store/mcp.py)
_SHA = re.compile(r"^[0-9a-f]{40}$")
_HASH = re.compile(r"^[0-9a-f]{64}$")
_REPO = re.compile(r"^https://[^\s/@]+/[^\s@]+$")
_HOST = re.compile(r"^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")
_LOCAL_HTTP = re.compile(r"^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(/|$)")
_FLOATING = re.compile(r"(^|[@=<>~^ ])(latest|next|canary|\*)$|[<>~^]|\|\|", re.IGNORECASE)
_PINNED = re.compile(r"(@|==)\d+\.\d+\.\d+")
_LAUNCHERS = {"npx", "npx.cmd", "npx.exe", "uvx", "uvx.exe", "uvx.cmd"}
_RUNTIME_OF = {"npx": "node", "npx.cmd": "node", "npx.exe": "node", "uvx": "python", "uvx.exe": "python", "uvx.cmd": "python"}
_HEAD_LINE = re.compile(r"^([0-9a-f]{40})\s+HEAD$", re.MULTILINE)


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


def manifest_hash(entry: dict[str, Any]) -> str:
    """Hash definisi server MCP (jenis, transport, perintah, argumen, url, auth, nama env, host API). Ini ``tree_hash`` item ``mcp``: mengubah perintah atau versi mengubah hash."""
    material = {
        "kind": entry.get("kind"),
        "transport": entry.get("transport"),
        "command": entry.get("command"),
        "args": list(entry.get("args") or []),
        "url": entry.get("url"),
        "auth": entry.get("auth") or "none",
        "env": sorted((entry.get("requires") or {}).get("env") or []),
        "api_hosts": sorted(entry.get("api_hosts") or []),
    }
    if entry.get("read_tools"):  # hanya ikut hash bila ada, supaya hash item lama tidak berubah
        material["read_tools"] = sorted(entry["read_tools"])
    return hashlib.sha256(json.dumps(material, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()


def _validate_mcp(entry_id: str, raw: dict[str, Any]) -> None:
    if not _MCP_ID.match(entry_id):
        raise _fail(entry_id, "an MCP item id is also the server id: lowercase letters, digits and hyphens, at most 32 characters.")
    auth = raw.get("auth", "none")
    if auth not in ("none", "oauth"):
        raise _fail(entry_id, "auth must be 'none' or 'oauth'.")
    transport = raw.get("transport")
    if transport == "http":
        url = raw.get("url")
        if not isinstance(url, str) or not (url.startswith("https://") or _LOCAL_HTTP.match(url)):
            raise _fail(entry_id, "an http MCP server needs an https url (http only for localhost).")
        if "@" in urlsplit(url).netloc:
            raise _fail(entry_id, "the url must not contain credentials (user@host).")  # 21.6-6c, D2-26
        if raw.get("command") or raw.get("args"):
            raise _fail(entry_id, "an http MCP server has no command or args.")
        return
    if transport != "stdio":
        raise _fail(entry_id, "transport must be 'stdio' or 'http'.")
    if auth != "none" or raw.get("url"):
        raise _fail(entry_id, "a stdio MCP server has neither auth nor url.")
    command, args = raw.get("command"), _strings(entry_id, raw.get("args", []), "args")
    if not isinstance(command, str) or not command.strip():
        raise _fail(entry_id, "a stdio MCP server needs a command.")
    if command.strip().lower() in _LAUNCHERS:
        # launcher paket: yang dicek adalah PAKETNYA (21.6-6c, D2-27); argumen lain (mis. ``--root=~/data``) bebas dari pola rentang
        spec = mcp_pin.package_spec(command, args)
        if spec is None or _FLOATING.search(spec):
            raise _fail(entry_id, "floating versions (latest, ranges) are not allowed; pin an exact version.")
        if not _PINNED.search(spec) or mcp_pin.pin_problem(command, args):
            raise _fail(entry_id, "npx/uvx packages must pin an exact version (name@1.2.3 or name==1.2.3).")
    elif any(_FLOATING.search(arg) for arg in args):
        raise _fail(entry_id, "floating versions (latest, ranges) are not allowed; pin an exact version.")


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
    if not isinstance(raw["kind"], str) or raw["kind"] not in KINDS:
        raise _fail(entry_id, "kind must be skill, mcp or plugin.")
    if raw.get("install_as") is not None and (raw["kind"] != "skill" or not skill_format.valid_name(raw["install_as"])):
        raise _fail(entry_id, "install_as is only for skills and must be a valid skill name.")
    if raw["kind"] != "mcp" and MCP_KEYS & set(raw):
        raise _fail(entry_id, "transport, command, args, url and auth belong to MCP items only.")
    if not isinstance(raw["repo"], str) or not _REPO.match(raw["repo"]):
        raise _fail(entry_id, "repo must be an https:// URL without credentials.")
    path = raw["path"]
    if not isinstance(path, str) or path.startswith(("/", "\\")) or ".." in Path(path).parts or "\\" in path:
        raise _fail(entry_id, "path must be a relative folder inside the repository.")
    if not isinstance(raw["commit_sha"], str) or not _SHA.match(raw["commit_sha"]):
        raise _fail(entry_id, "commit_sha must be a full 40-character lowercase SHA (no branches or tags).")
    if not isinstance(raw["tree_hash"], str) or not _HASH.match(raw["tree_hash"]):
        raise _fail(entry_id, "tree_hash must be a 64-character lowercase SHA-256.")
    if not isinstance(raw["license"], str) or raw["license"] not in LICENSES:  # list/dict tak-hashable tidak boleh menjadi TypeError (21.6-6c, D2-25)
        raise _fail(entry_id, "license must be one of " + ", ".join(sorted(LICENSES)) + ".")
    if isinstance(raw["tier"], bool) or not isinstance(raw["tier"], int) or raw["tier"] not in TIERS:
        raise _fail(entry_id, "tier must be 1, 2 or 3.")
    if not isinstance(raw["windows"], str) or raw["windows"] not in WINDOWS:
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
    entry = {**raw, "requires": {key: _strings(entry_id, requires.get(key, []), f"requires.{key}") for key in REQUIRES_KEYS}, "install_hints": dict(hints), "api_hosts": hosts, "path": path.strip("/")}
    roles = _strings(entry_id, raw.get("suggested_profiles", []), "suggested_profiles")  # petunjuk peran subagen (19.11), tidak memengaruhi hash
    if any(not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,31}", role) for role in roles):
        raise _fail(entry_id, "suggested_profiles must be profile ids (lowercase letters, digits, -).")
    entry["suggested_profiles"] = roles
    if raw["kind"] == "mcp":
        read_tools = _strings(entry_id, raw.get("read_tools", []), "read_tools")
        if any(not _TOOL_NAME.match(name) for name in read_tools):
            raise _fail(entry_id, "read_tools must be MCP tool names.")
        entry["read_tools"] = sorted(set(read_tools))
        _validate_mcp(entry_id, raw)
        if "args" in raw:
            entry["args"] = _strings(entry_id, raw["args"], "args")
        expected = manifest_hash(entry)
        if raw["tree_hash"] != expected:
            raise _fail(entry_id, f"tree_hash must equal the server definition hash ({expected}); the command, args, url, auth, env or hosts changed.")
    return entry


def load(path: Optional[Path] = None) -> list[dict[str, Any]]:
    """Baca dan periksa seluruh manifes. Satu item salah = seluruh manifes ditolak (daftar kepercayaan tidak boleh setengah rusak).

    Tanpa ``path``: manifes EFEKTIF = bundel installer, atau manifes jaringan yang bertanda tangan, lebih baru, dan valid (``catalog_manifest``)."""
    if path is None:
        import catalog_manifest

        try:
            document = catalog_manifest.effective_document()
        except (OSError, ValueError):
            raise CuratedError("curated_manifest_invalid", "The curated catalog manifest could not be read.") from None
        return parse(document)
    try:
        document = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise CuratedError("curated_manifest_invalid", "The curated catalog manifest could not be read.") from None
    return parse(document)


def parse(document: Any) -> list[dict[str, Any]]:
    """Periksa isi manifes (sudah berupa objek JSON): versi, daftar item, tiap item valid, id unik."""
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


def all_items() -> list[dict[str, Any]]:
    """Item bawaan + item sah dari folder manifes pemilik (``catalog_feed``, 1.9.0)."""
    import catalog_feed

    return catalog_feed.entries()


def listing(items: Optional[list[dict[str, Any]]] = None) -> list[dict[str, Any]]:
    """Bentuk untuk UI: kolom publik + status pemasangan + apakah jenisnya sudah bisa dipasang + sumber (``bundled``/``folder``) + apakah disetujui otomatis."""
    import catalog_feed

    from_folder = catalog_feed.folder_ids()
    rows = []
    for entry in all_items() if items is None else items:
        row = catalog.by_hash(entry["kind"], entry["tree_hash"])
        rows.append(
            {
                **{key: entry.get(key) for key in PUBLIC_KEYS},
                "state": row["review_status"] if row else "available",
                "installable": entry["kind"] in INSTALLABLE_KINDS,
                "unmet": unmet_requirements(entry),
                "source": "folder" if entry["id"] in from_folder else "bundled",
                "auto_approved": bool(row and row.get("auto_approved") and row["review_status"] == "approved"),
                "catalog_id": row["id"] if row else None,
            }
        )
    return rows


def unmet_requirements(entry: dict[str, Any]) -> list[dict[str, Any]]:
    """Prasyarat item yang belum terpenuhi di komputer ini (program di PATH, env, OS; peluncur ``npx``/``uvx`` untuk server MCP stdio) beserta petunjuk Windows (19.3). Tidak di-cache."""
    return skill_requirements.status(skill_requirements.entry_spec(entry), hints=entry.get("install_hints"))["unmet"]


def find(entry_id: str, items: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    for entry in all_items() if items is None else items:
        if entry["id"] == entry_id:
            return entry
    raise CuratedError("curated_item_not_found", "There is no such curated catalog item.")


# --- pemasangan (antrean) ------------------------------------------------------------------------------------------


def _public(entry: dict[str, Any]) -> dict[str, Any]:
    return {key: entry.get(key) for key in PUBLIC_KEYS}


def _fetch_pinned(entry: dict[str, Any], scratch_path: Path, runner: Any) -> tuple[Path, str]:
    """Ambil tepat SHA yang dipin dan kembalikan salinan tanpa ``.git`` (hash dihitung atas salinan ini). Tautan simbolik ditolak."""
    base, commit = skills_store.clone_git(entry["repo"], scratch_path, entry["path"] or None, runner or skills_store._git_runner, commit=entry["commit_sha"])
    links = skills_store.find_links(base)
    if links:
        raise CuratedError("curated_link_not_allowed", "symlinks and junctions are not allowed: " + ", ".join(links[:3]))
    pinned = scratch_path / "pinned"
    skills_store._copy_tree(base, pinned)
    return pinned, commit


def _audit_install(entry: dict[str, Any], commit: str, queued: int, skipped: int = 0) -> None:
    audit.record("catalog_import", "admin", "executed", summary=f"{catalog_import.CURATED_SUMMARY_PREFIX}{entry['id']}: {queued} diantrekan", detail={"curated": entry["id"], "kind": entry["kind"], "commit": commit[:12], "queued": queued, "skipped": skipped}, actor="user")


def _install_skill(entry: dict[str, Any], runner: Any) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="works-curated-") as scratch:
        scratch_path = Path(scratch)
        base_probe, commit = skills_store.clone_git(entry["repo"], scratch_path, entry["path"] or None, runner or skills_store._git_runner, commit=entry["commit_sha"])
        if not (base_probe / skill_format.SKILL_FILE).is_file():
            raise CuratedError("curated_skill_missing", "The pinned folder does not contain a SKILL.md.")
        links = skills_store.find_links(base_probe)
        if links:
            raise CuratedError("curated_link_not_allowed", "symlinks and junctions are not allowed: " + ", ".join(links[:3]))
        pinned = scratch_path / "pinned"
        skills_store._copy_tree(base_probe, pinned)  # tanpa .git, supaya hash sama dengan yang dihitung di manifes
        if skill_format.tree_hash(pinned) != entry["tree_hash"]:
            raise CuratedError("curated_hash_mismatch", "The content at the pinned commit does not match the reviewed hash; nothing was queued.")
        queued, skipped, _truncated = catalog_import.queue_skill_folders(pinned, scratch_path, source="git", url=entry["repo"], subdir=entry["path"] or None, commit=commit)
    if entry.get("install_as") and len(queued) == 1:  # beberapa skill bersarang tidak boleh berbagi satu nama pasang (21.6-6c, D2-28)
        catalog.set_install(queued[0]["id"], entry["install_as"], None)
    _audit_install(entry, commit, len(queued), len(skipped))
    if not queued:
        reason = skipped[0]["message"] if skipped else "the skill did not pass validation"
        raise CuratedError("curated_skill_invalid", f"The skill was not queued: {reason}")
    return {"entry": _public(entry), "commit": commit, "queued": [{**catalog_import.summary(item), "warnings": item.get("warnings", [])} for item in queued], "skipped": skipped}


def mcp_definition(entry: dict[str, Any]) -> dict[str, Any]:
    """Definisi yang ditinjau pemilik dan didaftarkan saat Approve; disimpan sebagai ``mcp.json`` di salinan yang dinilai."""
    return {
        "id": entry["id"],
        "transport": entry["transport"],
        "command": entry.get("command"),
        "args": list(entry.get("args") or []),
        "url": entry.get("url"),
        "auth": entry.get("auth") or "none",
        "requires": {"env": list(entry["requires"]["env"])},
        "api_hosts": list(entry["api_hosts"]),
        "read_tools": list(entry.get("read_tools") or []),
        "repo": entry["repo"],
        "commit_sha": entry["commit_sha"],
        "license": entry["license"],
    }


def _mcp_scan(entry: dict[str, Any]) -> tuple[dict[str, Any], str]:
    env = sorted(entry["requires"]["env"])
    if entry["transport"] == "stdio":
        command = entry["command"].strip()
        scan = {"risk": "medium", "categories": ["exec", "install"], "findings": [], "runtimes": [_RUNTIME_OF[command.lower()]] if command.lower() in _RUNTIME_OF else [], "env_names": env, "api_hosts": list(entry["api_hosts"]), "has_scripts": True}
        summary = "MCP server over stdio: runs a command on this computer"  # perintah penuh tampil di kartu persetujuan, tidak diulang di sini (L9.6c)
    else:
        scan = {"risk": "medium", "categories": ["network"], "findings": [], "runtimes": [], "env_names": env, "api_hosts": sorted({*entry["api_hosts"], _url_host(entry["url"])}), "has_scripts": False}
        summary = f"MCP server over HTTP: connects to {_url_host(entry['url'])}" + (" (OAuth sign-in)" if entry.get("auth") == "oauth" else "")
    if env:
        summary += "; needs " + ", ".join(env)
    return scan, summary + "."


def _url_host(url: str) -> str:
    return (urlsplit(url).hostname or "").lower()  # host sebenarnya, bukan teks sebelum ``:`` (``good.com:x@evil.com`` -> evil.com; 21.6-6c, D2-26)


def _install_mcp(entry: dict[str, Any]) -> dict[str, Any]:
    from store import mcp as mcp_store

    scan, summary = _mcp_scan(entry)
    item = catalog.record(
        "mcp", entry["id"], None, source="git", url=entry["repo"], subdir=entry["path"] or None, commit_sha=entry["commit_sha"], license=entry["license"], tree_hash=entry["tree_hash"], scan=scan, summary=summary
    )
    if item["review_status"] in ("new", "rejected") or (item["review_status"] == "approved" and mcp_store.get(entry["id"]) is None):
        catalog.set_review_status(item["id"], "queued")
        item = catalog.get(item["id"]) or item
    copy = catalog_import.cache_dir(item["id"])
    if item["review_status"] == "queued" and not (copy / "mcp.json").is_file():
        copy.mkdir(parents=True, exist_ok=True)
        (copy / "mcp.json").write_text(json.dumps(mcp_definition(entry), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    _audit_install(entry, entry["commit_sha"], 1)
    return {"entry": _public(entry), "commit": entry["commit_sha"], "queued": [{**catalog_import.summary(item), "warnings": []}], "skipped": []}


def _install_plugin(entry: dict[str, Any], runner: Any) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="works-curated-") as scratch:
        pinned, commit = _fetch_pinned(entry, Path(scratch), runner)
        try:
            info = plugin_store.inspect_plugin(pinned)
        except plugin_store.PluginError as exc:
            raise CuratedError("curated_plugin_invalid", f"The plugin did not pass validation: {exc}") from None
        if info["hash"] != entry["tree_hash"]:
            raise CuratedError("curated_hash_mismatch", "The content at the pinned commit does not match the reviewed hash; nothing was queued.")
        try:
            staged = plugin_store.stage(pinned, source="git", origin=f"{entry['repo']}@{commit}")  # satu-satunya kartu persetujuan: Plugins & skills
        except plugin_store.PluginError as exc:
            raise CuratedError("curated_plugin_invalid", f"The plugin did not pass validation: {exc}") from None
        item = catalog.record("plugin", info["name"], pinned, source="git", url=entry["repo"], subdir=entry["path"] or None, commit_sha=commit, license=info["license"], tree_hash=info["hash"])
        if item["review_status"] in ("new", "rejected"):
            catalog.set_review_status(item["id"], "queued")
        if staged.get("unchanged"):
            catalog.set_review_status(item["id"], "approved")  # sudah terpasang dengan isi yang sama
        item = catalog.get(item["id"]) or item
    _audit_install(entry, commit, 0 if staged.get("unchanged") else 1)
    return {"entry": _public(entry), "commit": commit, "queued": [{**catalog_import.summary(item), "warnings": info["warnings"]}], "skipped": [], "next": None if staged.get("unchanged") else "Approve this plugin in Plugins & skills."}


def install(entry_id: str, runner: Any = None, items: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    """Antrekan item terkurasi (``queued``); tidak ada yang aktif. Mengembalikan ``{entry, commit, queued, skipped}`` (plugin juga ``next``)."""
    entry = find(entry_id, items)
    if entry["kind"] not in INSTALLABLE_KINDS:  # cadangan bila jenis baru ditambah ke KINDS sebelum bisa dipasang
        raise CuratedError("curated_kind_unsupported", f"Installing a {entry['kind']} from the catalog is not available.")
    catalog_import.check_quota(curated=True)
    if entry["kind"] == "mcp":
        return _install_mcp(entry)
    if entry["kind"] == "plugin":
        return _install_plugin(entry, runner)
    return _install_skill(entry, runner)


# --- cek pembaruan -------------------------------------------------------------------------------------------------


def _remote_head(repo: str, runner: Any) -> Optional[str]:
    try:
        result = runner(["git", *skills_store._git_hardening(), "ls-remote", "--", repo, "HEAD"], 30)
    except Exception:  # noqa: BLE001 - jaringan mati, timeout, git tidak ada: dilaporkan per repo
        return None
    if result.returncode != 0:
        return None
    match = _HEAD_LINE.search((result.stdout or b"").decode("utf-8", errors="replace"))
    return match.group(1) if match else None


def check_updates(runner: Any = None, items: Optional[list[dict[str, Any]]] = None) -> list[dict[str, Any]]:
    """Bandingkan HEAD upstream tiap repo dengan SHA yang dipin. Hanya informasi: tidak mengubah manifes, tidak memasang, tidak mengantre.
    Isi baru datang bersama manifes dari rilis aplikasi; memasangnya kelak menjadi baris ``new`` (hash baru) yang harus disetujui lagi."""
    run = runner or skills_store._git_runner
    heads: dict[str, Optional[str]] = {}
    report: list[dict[str, Any]] = []
    for entry in all_items() if items is None else items:
        repo = entry["repo"]
        if repo not in heads:
            heads[repo] = _remote_head(repo, run)
        head = heads[repo]
        report.append(
            {"id": entry["id"], "kind": entry["kind"], "pinned_commit": entry["commit_sha"], "upstream_commit": head, "update_available": head is not None and head != entry["commit_sha"], "error": None if head else "unreachable"}
        )
    return report


# --- kebijakan baca-saja server katalog (20.2) ------------------------------------------------------------------------------

_manifest_cache: dict[str, Any] = {"stamp": None, "entries": []}


def reviewed_read_tools(server: dict[str, Any]) -> Optional[frozenset]:
    """Daftar tool baca-saja yang DITINJAU untuk server ini bila ia berasal dari item katalog (id sama DAN perintah/argumen/url sama persis dengan manifes); ``None`` bila bukan.

    Untuk server katalog, anotasi ``readOnlyHint`` dari server tidak dipercaya: hanya tool dalam daftar ini yang boleh jalan tanpa kartu (dan hanya bila pemilik menandai server ``trust=read``).
    Server yang tidak cocok dengan manifes (buatan sendiri, atau perintahnya diubah) mengikuti aturan lama."""
    import catalog_feed
    import catalog_manifest

    try:
        stamp = (catalog_manifest.fingerprint(), str(MANIFEST))
        if _manifest_cache["stamp"] != stamp:
            _manifest_cache.update({"stamp": stamp, "entries": [entry for entry in load() if entry["kind"] == "mcp"]})
        folder_entries = [entry for entry in catalog_feed.load_folder()[0] if entry["kind"] == "mcp"]
    except (OSError, CuratedError, TypeError, ValueError, KeyError):
        return None
    for entry in [*_manifest_cache["entries"], *folder_entries]:
        if entry["id"] != server.get("id"):
            continue
        if server.get("transport") != entry.get("transport"):
            return None
        args = server.get("args")
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except ValueError:
                return None
        if (server.get("command") or None) != (entry.get("command") or None) or list(args or []) != list(entry.get("args") or []) or (server.get("url") or None) != (entry.get("url") or None):
            return None
        return frozenset(entry.get("read_tools") or [])
    return None
