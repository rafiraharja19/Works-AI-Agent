"""Plugin sebagai paket (Fase 11): manifest + skill + konfigurasi server MCP, dipasang dengan persetujuan pengguna.

Format yang dikenali (subset format plugin Claude Code, dari dokumentasi publik; belum diverifikasi ulang terhadap versi terbaru):

* ``.claude-plugin/plugin.json``: ``name`` (wajib), ``version``, ``description``, ``license``, serta ``mcpServers`` inline (opsional).
* ``skills/<nama>/SKILL.md``: tiap skill divalidasi ``skill_format`` dan dipasang lewat ``skills_store``.
* ``.mcp.json``: ``{"mcpServers": {id: {command, args, env, cwd} | {type: "http", url}}}``.

Yang TIDAK diimpor, dan ditampilkan sebagai "tidak diimpor" saat persetujuan: ``commands/``, ``agents/``, ``hooks/``, output style, LSP,
dan semua yang lain. ``hooks`` menjalankan perintah shell di mesin pengguna tanpa persetujuan per tindakan, jadi tidak pernah dijalankan.

Aturan keamanan (diuji di ``test_plugins.py``):

* Tidak ada yang aktif sebelum pengguna menyetujui; isi staging berubah sejak diajukan -> persetujuan ditolak.
* Kode plugin tidak pernah dijalankan atau di-impor di proses agent. Satu-satunya jalan kode plugin berjalan adalah server MCP stdio, yang
  dijalankan ``mcp_manager`` sebagai proses terpisah dengan environment minimal; perintahnya ditampilkan apa adanya pada kartu persetujuan.
* Nilai ``env`` literal tidak disimpan (hanya referensi ``${VAR}`` -> ``env:VAR``); sisanya diabaikan dengan peringatan.
* Skill dan server milik plugin tidak boleh menimpa skill/server yang bukan miliknya; konflik membatalkan pemasangan.
* Skill dan plugin tidak pernah menambah izin; server MCP baru berstatus ``trust=ask``.
"""

from __future__ import annotations

import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Optional

import mcp_pin
import plugin_extras
import secret_patterns
import skill_format
import skills_store
import tool_hooks
from store import audit, catalog, db
from store import mcp as mcp_store

MANIFEST = Path(".claude-plugin") / "plugin.json"
MAX_FILES = 600
MAX_TOTAL_BYTES = 20 * 1024 * 1024
MAX_SKILLS = 30
MAX_SERVERS = 10
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")  # 32 karakter (sebelumnya 15); id server "<plugin>-<server>" tetap dibatasi 32 oleh registri MCP, dicek terpisah di bawah
SERVER_KEY_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
ENV_REF_RE = re.compile(r"^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$")
ROOT_VAR = "${CLAUDE_PLUGIN_ROOT}"
KNOWN_IGNORED = ("agents", "output-styles", "lsp", "settings.json", "themes")  # commands/ dan hooks/ didukung sejak 15.8-f


class PluginError(ValueError):
    """Kesalahan yang aman ditampilkan ke pengguna."""


def plugins_dir() -> Path:
    return db.data_dir() / "plugins"


def staging_dir() -> Path:
    return plugins_dir() / ".staging"


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _rmtree(path: Path) -> None:
    skills_store._rmtree(path)


# --- pembacaan paket -----------------------------------------------------------------------------------------------


def _inventory(root: Path) -> list[Path]:
    links = skills_store.find_links(root)  # symlink dan junction Windows (``is_symlink`` saja melewatkan junction; 21.6-6a, D2-02)
    if links:
        raise PluginError("The package contains a link: " + ", ".join(links[:3]))
    files: list[Path] = []
    total = 0
    for path in root.rglob("*"):
        if ".git" in path.relative_to(root).parts:
            continue
        if path.is_symlink():
            raise PluginError(f"The package contains a symlink: {path.relative_to(root).as_posix()}")
        if path.is_file():
            files.append(path)
            total += path.stat().st_size
    if len(files) > MAX_FILES:
        raise PluginError(f"Too many files ({len(files)} > {MAX_FILES}).")
    if total > MAX_TOTAL_BYTES:
        raise PluginError("The package is larger than the limit.")
    return files


def _read_json(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise PluginError(f"{path.name} is not valid JSON.") from exc
    if not isinstance(data, dict):
        raise PluginError(f"{path.name} must be a JSON object.")
    return data


def _mcp_servers(plugin: str, root: Path, manifest: dict[str, Any], warnings: list[str]) -> list[dict[str, Any]]:
    declared: dict[str, Any] = {}
    if (root / ".mcp.json").is_file():
        raw = _read_json(root / ".mcp.json")
        declared.update(raw.get("mcpServers", raw) if isinstance(raw.get("mcpServers", raw), dict) else {})
    inline = manifest.get("mcpServers")
    if isinstance(inline, dict):
        declared.update(inline)
    elif inline is not None:
        warnings.append("mcpServers in the manifest is a path or list: only the root .mcp.json and an inline object are read.")
    servers: list[dict[str, Any]] = []
    for key, spec in declared.items():
        if not SERVER_KEY_RE.match(str(key)) or not isinstance(spec, dict):
            raise PluginError(f"The MCP server name is not valid: {key!r}")
        server_id = f"{plugin}-{key}"
        if len(server_id) > 32:
            raise PluginError(f"The server id is too long: {server_id} (plugin name + server name must fit in 32 characters)")
        env_spec, args_spec, cwd_spec, command_spec = spec.get("env"), spec.get("args"), spec.get("cwd"), spec.get("command")
        if env_spec is not None and not isinstance(env_spec, dict):
            raise PluginError(f"{server_id}: env must be an object.")
        if args_spec is not None and not (isinstance(args_spec, list) and all(isinstance(a, (str, int, float)) and not isinstance(a, bool) for a in args_spec)):
            raise PluginError(f"{server_id}: args must be a list of strings.")
        if cwd_spec is not None and not isinstance(cwd_spec, str):
            raise PluginError(f"{server_id}: cwd must be a string.")
        if command_spec is not None and not isinstance(command_spec, str):
            raise PluginError(f"{server_id}: command must be a string.")
        env_refs: dict[str, str] = {}
        for name, value in (env_spec or {}).items():
            match = ENV_REF_RE.match(str(value))
            if match and re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", str(name)):
                reason = secret_patterns.denied_ref_reason(f"env:{match.group(1)}")
                if reason:
                    warnings.append(f"{server_id}: the env mapping for {name} was ignored ({reason}).")
                    continue
                env_refs[str(name)] = f"env:{match.group(1)}"
            else:
                warnings.append(f"{server_id}: the literal env value for {name} was ignored (not stored); provide it through an environment variable or a secret.")
        if spec.get("command"):
            args = [str(a) for a in spec.get("args") or []]
            problem = mcp_pin.pin_problem(str(spec["command"]), args)
            if problem:
                raise PluginError(f"{server_id}: {problem}")
            servers.append({"id": server_id, "transport": "stdio", "command": str(spec["command"]), "args": args, "cwd": spec.get("cwd"), "env_refs": env_refs})
        elif str(spec.get("type", "http")) in ("http", "streamable-http") and str(spec.get("url", "")).startswith(("http://", "https://")):
            servers.append({"id": server_id, "transport": "http", "url": str(spec["url"]), "env_refs": env_refs})
        else:
            warnings.append(f"{server_id}: this server type is not supported (only stdio and http); skipped.")
    if len(servers) > MAX_SERVERS:
        raise PluginError("Too many MCP servers in one package.")
    return servers


def inspect_plugin(root: Path) -> dict[str, Any]:
    """Validasi paket dan susun daftar komponen. Melempar ``PluginError`` bila ada yang tidak valid; tidak mengubah apa pun."""
    root = Path(root)
    if not (root / MANIFEST).is_file() or (root / MANIFEST).is_symlink():
        raise PluginError("The manifest .claude-plugin/plugin.json was not found.")
    _inventory(root)
    manifest = _read_json(root / MANIFEST)
    name = manifest.get("name")
    if not isinstance(name, str) or not NAME_RE.match(name):
        raise PluginError("The manifest name must use lowercase letters, digits, or hyphens, at most 32 characters.")
    version = str(manifest.get("version") or "0.0.0")[:40]
    warnings: list[str] = []
    skills: list[dict[str, Any]] = []
    skills_root = root / "skills"
    if skills_root.is_dir():
        for folder in sorted(p for p in skills_root.iterdir() if p.is_dir() and not p.name.startswith(".")):
            report = skill_format.validate_skill_dir(folder)
            if not report.ok:
                raise PluginError(f"Skill {folder.name} is not valid: " + "; ".join(report.errors[:3]))
            warnings.extend(f"skill {folder.name}: {w}" for w in report.warnings)
            skills.append({"name": folder.name, "description": report.description, "requested_tools": report.requested_tools, "hash": report.tree_hash})
    if len(skills) > MAX_SKILLS:
        raise PluginError("Too many skills in one package.")
    servers = _mcp_servers(name, root, manifest, warnings)
    commands = plugin_extras.read_commands(root, warnings)
    hooks = plugin_extras.read_hooks(root, warnings)
    ignored = sorted(entry.name for entry in root.iterdir() if entry.name in KNOWN_IGNORED)
    if not skills and not servers and not commands and not hooks:
        raise PluginError("The package has no skill, MCP server, command, or hook that can be installed.")
    return {
        "name": name,
        "version": version,
        "description": str(manifest.get("description") or "")[:500],
        "license": str(manifest.get("license"))[:100] if manifest.get("license") else None,
        "skills": skills,
        "mcp_servers": servers,
        "commands": [{"name": c["name"], "description": c["description"], "argument_hint": c["argument_hint"]} for c in commands],
        "hooks": hooks,
        "ignored": ignored,
        "warnings": warnings,
        "hash": skill_format.tree_hash(root),
    }




# --- antrean persetujuan -------------------------------------------------------------------------------------------


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for key, default in (("components", {}), ("installed_skills", []), ("installed_servers", [])):
        if key in row:
            value = row[key]
            row[key] = json.loads(value) if isinstance(value, str) else (value if value is not None else default)
    return row


def get(name: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM plugins WHERE name = ?", (name,)))


def list_plugins() -> list[dict[str, Any]]:
    return [_decode(row) for row in db.rows("SELECT * FROM plugins ORDER BY name")]  # type: ignore[misc]


def get_proposal(name: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM plugin_proposals WHERE name = ?", (name,)))


def list_proposals() -> list[dict[str, Any]]:
    return [_decode(row) for row in db.rows("SELECT * FROM plugin_proposals ORDER BY created_at")]  # type: ignore[misc]


def stage(src: Path, *, source: str, origin: Optional[str] = None) -> dict[str, Any]:
    """Validasi lalu taruh di antrean persetujuan. Yang tidak valid tidak masuk antrean (``PluginError``)."""
    if source not in ("folder", "zip", "git"):
        raise PluginError("source must be folder, zip, or git.")
    info = inspect_plugin(src)
    name = info["name"]
    installed = get(name)
    if installed is not None and installed["content_hash"] == info["hash"]:
        return {"unchanged": True, "plugin": installed, "report": info}
    target = staging_dir() / name
    skills_store._copy_tree(src, target)
    components = {key: info[key] for key in ("skills", "mcp_servers", "commands", "hooks", "ignored", "warnings")}
    targets = skill_targets(name, info, owned_skills_of(name, installed))
    components["skills"] = [{**skill, "install_as": targets.get(skill["name"]) if targets.get(skill["name"]) != skill["name"] else None} for skill in info["skills"]]
    with db.transaction():  # DELETE + INSERT atomik: gagal menyimpan tidak boleh menghapus usulan lama (21.6-6a, D2-08)
        db.execute("DELETE FROM plugin_proposals WHERE name = ?", (name,))
        db.execute(
            "INSERT INTO plugin_proposals (name, kind, version, description, license, source, origin, content_hash, components) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (name, "update" if installed else "new", info["version"], info["description"], info["license"], source, origin, info["hash"], _json(components)),
        )
    audit.record(
        f"plugin:{name}", "admin", "asked", summary=f"usulan plugin {name} {info['version']} dari {source}",
        detail={"hash": info["hash"][:16], "skills": len(info["skills"]), "servers": len(info["mcp_servers"])}, actor="user",
    )
    return {"unchanged": False, "proposal": get_proposal(name), "report": info}


def reject(name: str) -> bool:
    if not isinstance(name, str) or not NAME_RE.match(name):
        return False  # nama tidak valid tidak boleh sampai ke sistem berkas (21.6-6a, D2-01: ``..`` menghapus seluruh folder plugin)
    proposal = get_proposal(name)
    if proposal is None:
        return False
    removed = db.execute("DELETE FROM plugin_proposals WHERE name = ?", (name,)).rowcount > 0
    _rmtree(staging_dir() / name)
    if removed:
        audit.record(f"plugin:{name}", "admin", "denied", summary="tolak usulan plugin", actor="user")
        if proposal is not None:
            catalog.set_status_by_hash("plugin", proposal["content_hash"], "rejected")  # baris Catalog mengikuti keputusan di Plugins & skills (19.2)
    return removed


def _origin_repo(origin: Optional[str]) -> str:
    """Asal tanpa penanda versi: ``https://github.com/o/r@<sha>`` -> ``https://github.com/o/r``. Dipakai membandingkan SUMBER, bukan versinya."""
    text = str(origin or "")
    head, sep, tail = text.rpartition("@")
    return head if sep and tail and "/" not in tail else text


def owned_skills_of(plugin: str, installed: Optional[dict[str, Any]]) -> list[str]:
    """Skill terpasang yang MASIH milik plugin ini: asal ``plugin:<nama>@...``. Skill bernama sama yang diambil alih pemilik tidak ikut ditimpa/dihapus (21.6-6a, D2-12)."""
    if not installed:
        return []
    owned = []
    for skill in installed["installed_skills"]:
        row = skills_store.get(skill)
        if row is not None and str(row.get("origin") or "").startswith(f"plugin:{plugin}@"):
            owned.append(skill)
    return owned


def skill_targets(plugin: str, info: dict[str, Any], owned_skills: list[str]) -> dict[str, Optional[str]]:
    """Nama terpasang tiap skill di paket: nama aslinya bila bebas (atau milik plugin ini); bila sudah dipakai skill lain, ``<plugin>-<skill>``; ``None`` bila itu pun terpakai."""
    targets: dict[str, Optional[str]] = {}
    for skill in info["skills"]:
        name = skill["name"]
        taken = lambda candidate: candidate not in owned_skills and db.row("SELECT 1 FROM agent_skills WHERE name = ?", (candidate,)) is not None  # noqa: E731
        if not taken(name):
            targets[name] = name
            continue
        alias = f"{plugin}-{name}"[:64].rstrip("-")
        targets[name] = alias if skill_format.valid_name(alias) and not taken(alias) else None
    return targets


def _conflicts(info: dict[str, Any], owned_skills: list[str], owned_servers: list[str], targets: Optional[dict[str, Optional[str]]] = None) -> list[str]:
    problems = []
    for skill in info["skills"]:
        if targets is not None:
            if targets.get(skill["name"]) is None:
                problems.append(f"skill {skill['name']} already exists (it does not belong to this plugin) and its alternative name is taken too")
        elif skill["name"] not in owned_skills and db.row("SELECT 1 FROM agent_skills WHERE name = ?", (skill["name"],)):
            problems.append(f"skill {skill['name']} already exists (it does not belong to this plugin)")
    for server in info["mcp_servers"]:
        if server["id"] not in owned_servers and mcp_store.get(server["id"]) is not None:
            problems.append(f"MCP server {server['id']} already exists (it does not belong to this plugin)")
    return problems


def conflicts(info: dict[str, Any]) -> list[str]:
    """Bentrok nama skill/server di dalam paket dengan yang sudah terpasang dan bukan milik plugin ini (alasan yang sama dengan ``approve``)."""
    installed = get(info["name"])
    owned_skills = owned_skills_of(info["name"], installed)
    return _conflicts(info, owned_skills, list(installed["installed_servers"]) if installed else [], skill_targets(info["name"], info, owned_skills))


def _substitute(value: Optional[str], live: Path) -> Optional[str]:
    return value.replace(ROOT_VAR, str(live)) if isinstance(value, str) else value


def approve(name: str, *, actor: str = "user") -> dict[str, Any]:
    """Pasang usulan: salin paket, pasang skill (lewat ``skills_store``) dan daftarkan server MCP sebagai ``approved``.

    Pemanggil (router) menyambungkan ``servers_to_connect`` dan memutus ``servers_removed``.
    """
    proposal = get_proposal(name)
    if proposal is None:
        raise PluginError("There is no proposal for that plugin.")
    staged = staging_dir() / name
    info = inspect_plugin(staged) if staged.is_dir() else None
    if info is None or info["hash"] != proposal["content_hash"] or info["name"] != name:
        raise PluginError("The staged content changed since it was proposed or is no longer valid; propose it again.")
    installed = get(name)
    if actor != "user" and installed is not None and _origin_repo(installed.get("origin")) != _origin_repo(proposal.get("origin")):
        raise PluginError("A plugin with that name is already installed from another source; approve the update yourself in Plugins & skills.")  # 21.6-6b, D2-13
    owned_skills = owned_skills_of(name, installed)
    owned_servers = list(installed["installed_servers"]) if installed else []
    targets = skill_targets(name, info, owned_skills)
    problems = _conflicts(info, owned_skills, owned_servers, targets)
    if problems:
        raise PluginError("Conflict: " + "; ".join(problems))
    live = plugins_dir() / name
    new_servers = {server["id"] for server in info["mcp_servers"]}
    new_skills = {target for target in targets.values() if target}
    removed_servers = [server_id for server_id in owned_servers if server_id not in new_servers]
    removed_skills = [skill for skill in owned_skills if skill not in new_skills]
    skills_done: list[str] = []
    servers_done: list[str] = []
    hooks_skipped: list[dict[str, str]] = []
    snapshot = _snapshot([live, *(skills_store.skills_dir() / skill for skill in sorted({*owned_skills, *new_skills}))])
    try:
        with db.transaction():
            plugins_dir().mkdir(parents=True, exist_ok=True)
            skills_store._copy_tree(staged, live)
            for skill in info["skills"]:
                target = targets[skill["name"]] or skill["name"]
                folder = live / "skills" / skill["name"]
                origin = f"plugin:{name}@{info['version']}"
                result = skills_store.stage(folder, source=proposal["source"], origin=origin) if target == skill["name"] else skills_store.stage_as(folder, target, source=proposal["source"], origin=origin)
                if not result["ok"]:
                    raise PluginError(f"Skill {skill['name']} could not be installed: " + "; ".join((result.get("report") or {}).get("errors", [])[:2]))
                if not result.get("unchanged"):
                    skills_store.approve(target, actor=actor)
                skills_done.append(target)
            for server_id in removed_servers:
                mcp_store.delete(server_id)
            for skill_name in removed_skills:
                skills_store.remove(skill_name)
            for server in info["mcp_servers"]:
                if mcp_store.get(server["id"]) is not None:
                    mcp_store.delete(server["id"])  # versi baru dari plugin yang sama: daftarkan ulang dengan konfigurasi terbaru
                cwd = _substitute(server.get("cwd"), live) or (str(live) if server["transport"] == "stdio" else None)
                mcp_store.add_server(
                    server["id"], server["transport"], command=_substitute(server.get("command"), live), args=[_substitute(a, live) or "" for a in server.get("args") or []],
                    cwd=cwd, url=server.get("url"), env_refs=server.get("env_refs"), trust="ask",
                )
                mcp_store.set_status(server["id"], "approved")
                servers_done.append(server["id"])
            db.execute("DELETE FROM tool_hooks WHERE plugin = ?", (name,))  # versi baru: hook lama diganti; hook baru tidak aktif sampai disetujui
            for hook in info["hooks"]:
                try:
                    created = tool_hooks.create(hook["name"], hook["event"], plugin_extras.substitute(hook["argv"], live), hook["tools"], hook["timeout"])
                except tool_hooks.HookError as exc:
                    hooks_skipped.append({"name": hook["name"], "reason": exc.message[:200]})  # dilaporkan, bukan ditelan: plugin tetap terpasang (21.6-6a, D2-05)
                    continue
                db.execute("UPDATE tool_hooks SET plugin = ? WHERE id = ?", (name, created["id"]))
            db.execute("DELETE FROM plugins WHERE name = ?", (name,))
            db.execute(
                "INSERT INTO plugins (name, version, description, license, source, origin, content_hash, components, installed_skills, installed_servers, approved_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (name, info["version"], info["description"], info["license"], proposal["source"], proposal["origin"], info["hash"], _json(proposal["components"]), _json(skills_done), _json(servers_done), db.now_iso()),
            )
            db.execute("DELETE FROM plugin_proposals WHERE name = ?", (name,))
    except BaseException:
        _restore(snapshot)  # basis data sudah di-rollback; berkas (plugin dan folder skill) dipulihkan ke keadaan sebelum persetujuan (21.6-5, D2-03)
        raise
    finally:
        _discard(snapshot)
    _rmtree(staged)
    catalog.set_status_by_hash("plugin", info["hash"], "approved")  # baris Catalog (bila berasal dari daftar terkurasi) mengikuti keputusan ini
    audit.record(f"plugin:{name}", "admin", "approved", summary=f"setujui plugin {name} {info['version']}", detail={"hash": info["hash"][:16], "skills": skills_done, "servers": servers_done, "hooks_skipped": hooks_skipped}, actor=actor)
    return {"plugin": get(name), "servers_to_connect": servers_done, "servers_removed": removed_servers, "hooks_skipped": hooks_skipped}


def _snapshot(folders: list[Path]) -> tuple[Path, list[tuple[Path, Optional[Path]]]]:
    """Cadangan sementara tiap folder yang ada; folder yang belum ada dicatat ``None`` supaya dibuang saat pemulihan."""
    backup = Path(tempfile.mkdtemp(prefix="works-plugin-bak-"))
    entries: list[tuple[Path, Optional[Path]]] = []
    for index, folder in enumerate(folders):
        if folder.is_dir():
            copy = backup / str(index)
            shutil.copytree(folder, copy, symlinks=True)
            entries.append((folder, copy))
        else:
            entries.append((folder, None))
    return backup, entries


def _restore(snapshot: tuple[Path, list[tuple[Path, Optional[Path]]]]) -> None:
    for folder, copy in snapshot[1]:
        try:
            _rmtree(folder)
            if copy is not None:
                shutil.copytree(copy, folder, symlinks=True)
        except OSError:
            pass  # pemulihan sebaik mungkin; galat aslinya yang dilaporkan


def _discard(snapshot: tuple[Path, list[tuple[Path, Optional[Path]]]]) -> None:
    shutil.rmtree(snapshot[0], ignore_errors=True)


def remove(name: str) -> dict[str, Any]:
    """Lepas plugin beserta skill dan server MCP miliknya. Mengembalikan server yang harus diputus pemanggil."""
    installed = get(name)
    if installed is None:
        raise PluginError("That plugin is not installed.")
    for skill in owned_skills_of(name, installed):
        skills_store.remove(skill)
    for server_id in installed["installed_servers"]:
        mcp_store.delete(server_id)
    db.execute("DELETE FROM tool_hooks WHERE plugin = ?", (name,))
    db.execute("DELETE FROM plugins WHERE name = ?", (name,))
    db.execute("DELETE FROM plugin_proposals WHERE name = ?", (name,))
    for folder in (plugins_dir() / name, staging_dir() / name):
        _rmtree(folder)
    catalog.set_status_by_hash("plugin", installed["content_hash"], "rejected")  # baris katalog tidak boleh tetap "approved" padahal tidak terpasang (21.6-6a, D2-06)
    audit.record(f"plugin:{name}", "admin", "denied", summary=f"lepas plugin {name}", detail={"skills": installed["installed_skills"], "servers": installed["installed_servers"]}, actor="user")
    return {"servers_removed": installed["installed_servers"]}


# --- pemasangan dari sumber ----------------------------------------------------------------------------------------


def _find_plugin_root(base: Path) -> Path:
    if (base / MANIFEST).is_file():
        return base
    candidates = [p for p in base.iterdir() if p.is_dir() and not p.name.startswith(".") and (p / MANIFEST).is_file()]
    if len(candidates) == 1:
        return candidates[0]
    raise PluginError("The manifest .claude-plugin/plugin.json was not found at the root of the source.")


def install(source: str, location: str, *, subdir: Optional[str] = None, git_runner: Any = None) -> dict[str, Any]:
    """Ajukan dari ``folder`` | ``zip`` | ``git``. Hasilnya SELALU masuk antrean persetujuan (tidak pernah langsung aktif)."""
    if source not in ("folder", "zip", "git"):
        raise PluginError("source must be folder, zip, or git.")
    with tempfile.TemporaryDirectory(prefix="works-plugin-") as scratch:
        scratch_path = Path(scratch)
        origin = location
        try:
            if source == "folder":
                base = Path(location).expanduser()
                if not base.is_dir():
                    raise PluginError("The source folder does not exist.")
            elif source == "zip":
                archive = Path(location).expanduser()
                if not archive.is_file():
                    raise PluginError("The zip file does not exist.")
                try:
                    skills_store.safe_extract_zip(archive, scratch_path / "zip")
                except zipfile.BadZipFile as exc:
                    raise PluginError("The zip file is not valid.") from exc
                base = scratch_path / "zip"
            else:
                base, commit = skills_store.clone_git(location, scratch_path, subdir, git_runner or skills_store._git_runner)
                origin = f"{location}@{commit}" if commit else location
        except skills_store.SkillError as exc:
            raise PluginError(str(exc)) from exc
        return stage(_find_plugin_root(base), source=source, origin=origin)
