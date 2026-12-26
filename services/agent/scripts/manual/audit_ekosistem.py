"""Audit ekosistem (20.1, HANYA BACA): inventaris semua skill, tool bawaan, server MCP, plugin, dan katalog yang terpasang, lengkap dengan temuan otomatis.

Skrip ini tidak mengubah apa pun: database dibuka ``mode=ro`` lewat URI SQLite, folder skill hanya dibaca, tidak ada jaringan, dan server MCP TIDAK dijalankan
(jumlah tool MCP butuh sambungan hidup, jadi dilaporkan sebagai ``perlu uji hidup``). Hasilnya deterministik untuk data dan ``--now`` yang sama.

Contoh (dari ``services/agent``):
    .venv/Scripts/python.exe scripts/manual/audit_ekosistem.py                       # data nyata di %APPDATA%\\Works, Markdown ke layar
    .venv/Scripts/python.exe scripts/manual/audit_ekosistem.py --out ../../docs/design/audit-ekosistem-data.md
    .venv/Scripts/python.exe scripts/manual/audit_ekosistem.py --data-dir D:\\salinan\\Works --now 2026-10-30 --json

Temuan (kolom keputusan diisi pemilik di laporan): deskripsi lemah, tumpang tindih, tidak pernah dipakai, rusak (tampered/nonaktif/prasyarat), biaya token,
tingkat izin tanpa kartu, dan lisensi/pemindaian ulang katalog.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import approval_policy  # noqa: E402
import curated_catalog  # noqa: E402
import skill_requirements  # noqa: E402
import subagents  # noqa: E402
import tool_registry  # noqa: E402
import tools_local  # noqa: E402

WEAK_DESCRIPTION_CHARS = 60
TRIGGER_WORDS = re.compile(r"(?i)\b(use when|use this|when the user|when you|gunakan|saat|bila|ketika|if the user|trigger)\b")
OVERLAP_THRESHOLD = 0.5
DEAD_AFTER_DAYS = 30
AUDIT_WINDOW_DAYS = 90
# Tool bertingkat izin tulis yang SENGAJA tanpa kartu; alasannya dicatat di laporan alih-alih jadi temuan berulang.
INTENTIONAL_NO_CARD = {
    "memory_save": "catatan memori agent ditinjau di Knowledge > Memory dan diblokir di mode Plan (docs/tools-and-permissions.md)",
}
GROUP_SECRET_PREFIXES = ("mcp_env_", "skill_env_")
STOP_WORDS = frozenset("a an the and or of to for in on with is are be use when user this that dan atau yang untuk di ke dari dengan saat bila".split())


def default_data_dir() -> Path:
    configured = os.getenv("WORKS_DATA_DIR", "").strip()
    return Path(configured) if configured else Path(os.environ.get("APPDATA", str(Path.home()))) / "Works"


def connect_readonly(data_dir: Path) -> sqlite3.Connection:
    path = data_dir / "works.db"
    if not path.is_file():
        raise SystemExit(f"Database tidak ditemukan: {path}")
    connection = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA query_only = ON")
    return connection


def rows(connection: sqlite3.Connection, sql: str, params: tuple = ()) -> list[dict[str, Any]]:
    try:
        return [dict(row) for row in connection.execute(sql, params)]
    except sqlite3.Error:
        return []  # tabel belum ada pada versi data yang lebih lama


def words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]{3,}", text.lower()) if w not in STOP_WORDS}


def jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a and b else 0.0


def tokens(text: str) -> int:
    return (len(text) + 3) // 4


# --- pengumpulan -------------------------------------------------------------------------------------------------------------


def audit_usage(connection: sqlite3.Connection, now: date) -> dict[str, dict[str, Any]]:
    since = (datetime.combine(now, datetime.min.time()) - timedelta(days=AUDIT_WINDOW_DAYS)).strftime("%Y-%m-%dT%H:%M:%S")
    usage: dict[str, dict[str, Any]] = {}
    for row in rows(connection, "SELECT tool, decision, COUNT(*) AS n, MAX(created_at) AS last FROM audit_log WHERE created_at >= ? GROUP BY tool, decision", (since,)):
        item = usage.setdefault(row["tool"], {"total": 0, "asked": 0, "denied": 0, "failed": 0, "last": ""})
        item["total"] += row["n"]
        if row["decision"] in item:
            item[row["decision"]] += row["n"]
        item["last"] = max(item["last"], row["last"] or "")
    return usage


def collect_tools(usage: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    roles = {t.name: (t.role, t.reason) for t in tool_registry.TOOLS.values() if t.role != tool_registry.INTERNAL}
    items = []
    for name in sorted(roles):
        role, reason = roles[name]
        meta = subagents.STATIC_TOOLS.get(name) or {}
        tier = tools_local.TIERS.get(name) or meta.get("tier")
        description = str(meta.get("description") or reason or "")
        items.append(
            {
                "name": name,
                "role": role,
                "tier": tier,
                "card": name in approval_policy.APPROVAL_TOOLS,
                "description_chars": len(description),
                "uses_90d": usage.get(name, {}).get("total", 0),
                "last_used": usage.get(name, {}).get("last", ""),
            }
        )
    return items


def collect_skills(connection: sqlite3.Connection, data_dir: Path, now: date) -> list[dict[str, Any]]:
    skills_root = Path(os.getenv("WORKS_SKILLS_DIR", "").strip() or data_dir / "skills")
    out = []
    for row in rows(connection, "SELECT * FROM agent_skills ORDER BY name"):
        spec = None
        try:
            spec = json.loads(row["requirements"]) if row.get("requirements") else None
        except ValueError:
            spec = None
        folder = skills_root / row["name"]
        if spec is None and folder.is_dir():
            spec = skill_requirements.parse_folder(folder)
        unmet = skill_requirements.status(spec or skill_requirements.empty_spec())["unmet"]
        created = (row.get("created_at") or "")[:10]
        try:
            age_days = (now - date.fromisoformat(created)).days
        except ValueError:
            age_days = 0
        out.append(
            {
                "name": row["name"],
                "description": row["description"],
                "description_chars": len(row["description"]),
                "tokens": tokens(row["description"]),
                "enabled": bool(row["enabled"]),
                "tampered": bool(row["tampered"]),
                "source": row["source"],
                "license": row.get("license") or "",
                "use_count": row.get("use_count") or 0,
                "success_rate": ((row.get("success_count") or 0) / ((row.get("success_count") or 0) + (row.get("fail_count") or 0))) if ((row.get("success_count") or 0) + (row.get("fail_count") or 0)) else None,
                "age_days": age_days,
                "unmet": [f"{u.get('kind')}:{u.get('name')}" for u in unmet],
            }
        )
    return out


def collect_mcp(connection: sqlite3.Connection, usage: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    calls = rows(connection, "SELECT summary, COUNT(*) AS n FROM audit_log WHERE tool = 'mcp_call' GROUP BY summary")
    out = []
    for row in rows(connection, "SELECT id, transport, command, args, url, trust, status, created_at FROM mcp_servers ORDER BY id"):
        used = sum(c["n"] for c in calls if c["summary"] and row["id"] in c["summary"])
        target = row["url"] or " ".join([row["command"] or "", *(json.loads(row["args"]) if row["args"] else [])]).strip()
        out.append({"id": row["id"], "transport": row["transport"], "target": re.sub(r"https?://([^/]+).*", r"\1", target)[:80], "trust": row["trust"], "status": row["status"], "mcp_calls_logged": used, "tools": "perlu uji hidup"})
    return out


def collect_plugins(connection: sqlite3.Connection) -> list[dict[str, Any]]:
    out = []
    for row in rows(connection, "SELECT name, version, description, license, source, installed_skills, installed_servers FROM plugins ORDER BY name"):
        out.append({"name": row["name"], "version": row["version"], "license": row["license"] or "", "source": row["source"], "skills": len(json.loads(row["installed_skills"] or "[]")), "servers": len(json.loads(row["installed_servers"] or "[]"))})
    return out


def collect_catalog(connection: sqlite3.Connection) -> list[dict[str, Any]]:
    return rows(connection, "SELECT kind, review_status, COUNT(*) AS n FROM catalog_items GROUP BY kind, review_status ORDER BY kind, review_status")


def collect_secrets(connection: sqlite3.Connection) -> list[dict[str, Any]]:
    """Hanya NAMA rahasia aplikasi dan apakah terisi; nilai, ciphertext, dan empat karakter terakhir tidak pernah dibaca. Rahasia per server/skill hanya dihitung."""
    import secret_store

    stored = {row["name"] for row in rows(connection, "SELECT name FROM secrets")}
    known = list(secret_store.KNOWN_SECRETS) + ["gmail_oauth_client_id", "gmail_oauth_client_secret", "gmail_refresh_token"]
    out = [{"name": name, "set": name in stored} for name in sorted(known)]
    for prefix in GROUP_SECRET_PREFIXES:
        out.append({"name": f"{prefix}* (per server/skill)", "set": any(name.startswith(prefix) for name in stored), "count": sum(1 for name in stored if name.startswith(prefix))})
    return out


def collect_curated(connection: sqlite3.Connection) -> list[dict[str, Any]]:
    """Isi ``catalog/curated.json`` (dibaca dari berkas) dan status tiap item di database nyata (dicari lewat hash isi, hanya baca)."""
    out = []
    for entry in sorted(curated_catalog.load(), key=lambda e: e["id"]):
        match = rows(connection, "SELECT review_status FROM catalog_items WHERE kind = ? AND tree_hash = ? LIMIT 1", (entry["kind"], entry["tree_hash"]))
        out.append(
            {
                "id": entry["id"],
                "kind": entry["kind"],
                "license": entry["license"],
                "tier": entry["tier"],
                "windows": entry["windows"],
                "pinned": entry["commit_sha"][:7],
                "requires": ", ".join(entry["requires"]["bins"] + entry["requires"]["env"]) or "-",
                "suggested_profiles": ", ".join(entry.get("suggested_profiles") or []) or "-",
                "state": match[0]["review_status"] if match else "belum dipasang",
            }
        )
    return out


# --- mode hidup (opsional) ----------------------------------------------------------------------------------------------------


def collect_live(api_url: str, token: str, fetch=None) -> list[dict[str, Any]]:
    """Jumlah dan ukuran skema tool tiap server MCP dari APLIKASI YANG SEDANG BERJALAN: satu GET ``/api/mcp/servers`` (tidak memulai server apa pun).
    ``api_url`` harus alamat loopback; token dibaca dari variabel lingkungan dan tidak dicetak."""
    from urllib.parse import urlparse

    parsed = urlparse(api_url)
    if parsed.scheme != "http" or parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
        raise SystemExit("--api-url harus http://127.0.0.1:<port> (mode hidup hanya ke aplikasi lokal).")
    if fetch is None:
        def fetch(url: str) -> Any:
            request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
            with urllib.request.urlopen(request, timeout=15) as response:  # noqa: S310 - loopback dipaksa di atas
                return json.loads(response.read())
    data = fetch(api_url.rstrip("/") + "/api/mcp/servers")
    servers = data.get("servers", data) if isinstance(data, dict) else data
    out = []
    for server in sorted(servers, key=lambda item: str(item.get("id"))):
        runtime = server.get("runtime") or {}
        tools = runtime.get("tools") or []
        out.append(
            {
                "id": str(server.get("id")),
                "connected": bool(runtime.get("connected")),
                "tools": len(tools),
                "schema_tokens": tokens(json.dumps(tools, sort_keys=True, ensure_ascii=False)),
                "needs_approval": sum(1 for tool in tools if isinstance(tool, dict) and tool.get("needs_approval")),
            }
        )
    return out


# --- temuan ------------------------------------------------------------------------------------------------------------------


def findings(tools: list[dict], skills: list[dict], mcp: list[dict]) -> list[dict[str, str]]:
    found: list[dict[str, str]] = []

    def add(kind: str, item: str, detail: str) -> None:
        found.append({"kind": kind, "item": item, "detail": detail})

    for skill in skills:
        text = skill["description"]
        if len(text) < WEAK_DESCRIPTION_CHARS or not TRIGGER_WORDS.search(text):
            add("deskripsi_lemah", skill["name"], f"{skill['description_chars']} karakter; " + ("tanpa kata pemicu (kapan dipakai)" if not TRIGGER_WORDS.search(text) else "terlalu pendek"))
        if skill["tampered"]:
            add("rusak", skill["name"], "isi berbeda dari yang disetujui (tampered)")
        if not skill["enabled"]:
            add("nonaktif", skill["name"], "dimatikan")
        if skill["unmet"]:
            add("prasyarat_belum_terpenuhi", skill["name"], ", ".join(skill["unmet"]))
        if skill["use_count"] == 0 and skill["age_days"] > DEAD_AFTER_DAYS:
            add("tidak_pernah_dipakai", skill["name"], f"use_count 0 sejak {skill['age_days']} hari")
        if skill["success_rate"] is not None and skill["success_rate"] < 0.5 and skill["use_count"] >= 3:
            add("sering_gagal", skill["name"], f"tingkat berhasil {skill['success_rate']:.0%} dari {skill['use_count']} pemakaian")
    sets = [(skill["name"], words(skill["description"])) for skill in skills]
    for index, (name_a, set_a) in enumerate(sets):
        for name_b, set_b in sets[index + 1 :]:
            score = jaccard(set_a, set_b)
            if score >= OVERLAP_THRESHOLD:
                add("tumpang_tindih", f"{name_a} <> {name_b}", f"kemiripan deskripsi {score:.0%}")
    for tool in tools:
        if tool["tier"] and tool["tier"] != "read" and not tool["card"] and tool["role"] != tool_registry.RESERVED:
            if tool["name"] in INTENTIONAL_NO_CARD:
                continue_note = INTENTIONAL_NO_CARD[tool["name"]]
                add("dikecualikan_dengan_alasan", tool["name"], f"tingkat {tool['tier']} tanpa kartu: {continue_note}")
            else:
                add("tingkat_izin_tanpa_kartu", tool["name"], f"tingkat {tool['tier']} tetapi tidak di APPROVAL_TOOLS (periksa apakah penegakan ada di jalur lain)")
        side_effect = bool(tool["card"] or (tool["tier"] and tool["tier"] != "read"))  # tool baca memang tidak masuk audit_log, jadi tidak dinilai
        if side_effect and tool["role"] != tool_registry.RESERVED and tool["uses_90d"] == 0:
            add("tidak_pernah_dipakai", tool["name"], f"tool berefek samping tanpa catatan audit dalam {AUDIT_WINDOW_DAYS} hari")
    for server in mcp:
        if server["status"] == "approved" and server["mcp_calls_logged"] == 0:
            add("tidak_pernah_dipakai", f"mcp:{server['id']}", "disetujui tetapi tidak ada panggilan tercatat")
        if server["status"] in ("pending", "denied"):
            add("belum_aktif", f"mcp:{server['id']}", server["status"])
    return sorted(found, key=lambda f: (f["kind"], f["item"]))


def build_report(connection: sqlite3.Connection, data_dir: Path, now: date) -> dict[str, Any]:
    usage = audit_usage(connection, now)
    tools = collect_tools(usage)
    skills = collect_skills(connection, data_dir, now)
    mcp = collect_mcp(connection, usage)
    plugins = collect_plugins(connection)
    catalog = collect_catalog(connection)
    curated = collect_curated(connection)
    secrets_status = collect_secrets(connection)
    top_cost = sorted(({"name": s["name"], "tokens": s["tokens"]} for s in skills), key=lambda x: (-x["tokens"], x["name"]))[:10]
    return {
        "now": now.isoformat(),
        "counts": {"tools": len(tools), "skills": len(skills), "mcp_servers": len(mcp), "plugins": len(plugins), "catalog_rows": sum(c["n"] for c in catalog)},
        "tools": tools,
        "skills": skills,
        "mcp": mcp,
        "plugins": plugins,
        "catalog": catalog,
        "curated": curated,
        "secrets": secrets_status,
        "top_skill_description_tokens": top_cost,
        "findings": findings(tools, skills, mcp),
    }


# --- dari berkas Export capabilities (20.3, TANPA database) ---------------------------------------------------------------------


_NAME_SAFE = re.compile(r"[^A-Za-z0-9_]")


def mcp_tools_by_server(sub_tools: list[dict[str, Any]], servers: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """Tool MCP per server dari bagian ``subagent_tools`` ekspor (nama persis seperti yang dilihat model: ``{server}__{tool}`` dengan karakter di luar [A-Za-z0-9_] jadi ``_``,
    dipotong 60, akhiran ``_N`` bila bentrok; sama dengan ``mcp_manager._declared_name``). Tool perantara katalog malas (tool_search, tool_describe, dispatch_action) tidak dihitung."""
    meta = {"tool_search", "tool_describe", "dispatch_action"}
    prefixes = sorted(((_NAME_SAFE.sub("_", str(s.get("id"))) + "__", str(s.get("id"))) for s in servers), key=lambda item: -len(item[0]))
    out: dict[str, list[dict[str, Any]]] = {str(s.get("id")): [] for s in servers}
    for tool in sub_tools:
        name = str(tool.get("name"))
        if tool.get("source") != "mcp" or name in meta:
            continue
        for prefix, server_id in prefixes:
            if name.startswith(prefix):
                out[server_id].append({"declared": name, "selectable": bool(tool.get("selectable")), "needs_approval": bool(tool.get("approval")), "tier": tool.get("tier")})
                break
    return out

def _section(data: dict[str, Any], name: str) -> Any:
    return (data.get("sections") or {}).get(name)


def report_from_export(data: dict[str, Any]) -> dict[str, Any]:
    """Laporan dari berkas ``works-capabilities`` (tombol Export capabilities di Settings > Diagnostics). Tidak membuka database dan tidak memakai jaringan."""
    if data.get("format") != "works-capabilities" or data.get("version") != 1:
        raise SystemExit("Bukan berkas works-capabilities versi 1.")
    skills_raw = (_section(data, "skills") or {}).get("skills", [])
    servers_raw = (_section(data, "mcp_servers") or {}).get("servers", [])
    plugins_raw = _section(data, "plugins") or {}
    catalog_raw = (_section(data, "catalog") or {}).get("items", [])
    sub_tools = (_section(data, "subagent_tools") or {}).get("tools", [])
    profiles = (_section(data, "subagent_profiles") or {}).get("profiles", [])
    skills = [
        {
            "name": s.get("name"),
            "enabled": bool(s.get("enabled")),
            "tampered": bool(s.get("tampered")),
            "source": s.get("source"),
            "use_count": s.get("use_count") or 0,
            "description_tokens": tokens(str(s.get("description") or "")),
            "unmet": [f"{u.get('kind')}:{u.get('name')}" for u in ((s.get("requirements_status") or {}).get("unmet") or [])],
        }
        for s in skills_raw
    ]
    names = mcp_tools_by_server(sub_tools, servers_raw)
    servers = []
    for server in sorted(servers_raw, key=lambda item: str(item.get("id"))):
        runtime = server.get("runtime") or {}  # None = server terdaftar tetapi belum pernah disambungkan (mis. disetujui otomatis)
        listed = names.get(str(server.get("id")), [])
        servers.append(
            {
                "id": str(server.get("id")),
                "status": server.get("status"),
                "trust": server.get("trust"),
                "connected": bool(runtime.get("connected")),
                "needs_sign_in": bool(runtime.get("needs_sign_in")),
                "never_connected": not runtime,
                "error": runtime.get("error"),
                "tools": len(listed),
                "tools_needing_approval": sum(1 for t in listed if t["needs_approval"]),
                "declared": [t["declared"] for t in listed],
            }
        )
    return {
        "exported_at": data.get("exported_at"),
        "errors": data.get("errors") or {},
        "counts": {"skills": len(skills), "mcp_servers": len(servers), "plugins": len(plugins_raw.get("installed", [])), "catalog_items": len(catalog_raw), "profiles": len(profiles), "subagent_tools": len(sub_tools)},
        "skills": sorted(skills, key=lambda s: str(s["name"])),
        "mcp": servers,
        "plugins": [{"name": p.get("name"), "version": p.get("version")} for p in plugins_raw.get("installed", [])],
        "subagent_selectable": sorted(t["name"] for t in sub_tools if t.get("selectable")),
        "subagent_tool_approval": {t["name"]: bool(t.get("approval")) for t in sub_tools if t.get("selectable")},
        "subagent_default_profile": (_section(data, "subagent_settings") or {}).get("default_profile"),
        "profiles": [{"id": p.get("id"), "tools": p.get("tools", []), "skills": p.get("skills", [])} for p in profiles],
    }


def resolve_skill(name: str, installed: set[str]) -> Optional[str]:
    """Nama terpasang untuk ID manifes: sama persis, atau berawalan (``acme-<nama>``) karena bentrok, atau tanpa awalan sumber (``sp-``, ``ao-``, ``hermes-``, ...)."""
    if name in installed:
        return name
    prefixes = ("sp-", "ao-", "mp-", "hermes-", "openclaw-", "anthropic-")
    bases = [name] + [name[len(p):] for p in prefixes if name.startswith(p)]
    for base in bases[1:]:
        if base in installed:
            return base
    awalan = sorted({candidate for candidate in installed for base in bases if candidate.endswith("-" + base)})
    return awalan[0] if len(awalan) == 1 else None  # ambigu (lebih dari satu) = tidak ditebak


def lock_profiles(export_report: dict[str, Any], draft: dict[str, Any]) -> dict[str, Any]:
    """Cocokkan profil draf dengan keadaan nyata: tool yang tersedia (dapat dipilih subagen, termasuk tool MCP yang tersambung), skill terpasang (nama terpasang menggantikan
    ID manifes). Mengembalikan profil final (hanya yang tersedia) dan daftar yang hilang/diubah, supaya pemilik memutuskan, bukan skrip."""
    selectable = set(export_report["subagent_selectable"])
    installed = {s["name"] for s in export_report["skills"] if s["enabled"] and not s["tampered"]}
    locked, notes = [], []
    for profile in draft.get("profiles", []):
        tools = [t for t in profile.get("tools", []) if t in selectable]
        approval = export_report.get("subagent_tool_approval", {})
        proposal_only = [t for t in tools if approval.get(t)]  # tool yang hanya menjadi usulan (kartu): tool MCP butuh trust=read, atau tool tulis/exec bawaan
        skills, renamed = [], []
        for skill in profile.get("skills", []):
            found = resolve_skill(skill, installed)
            if found:
                skills.append(found)
                if found != skill:
                    renamed.append(f"{skill} -> {found}")
        notes.append(
            {
                "id": profile["id"],
                "missing_tools": [t for t in profile.get("tools", []) if t not in selectable],
                "missing_skills": [s for s in profile.get("skills", []) if not resolve_skill(s, installed)],
                "renamed_skills": renamed,
                "proposal_only_tools": proposal_only,
                "kept_tools": len(tools),
                "kept_skills": len(skills),
            }
        )
        locked.append({**{k: v for k, v in profile.items()}, "tools": tools, "skills": sorted(set(skills), key=skills.index)})
    return {"version": 1, "status": f"DIKUNCI dari ekspor {export_report.get('exported_at')}; tool/skill yang tidak ada dibuang dan dicatat di laporan", "profiles": locked, "notes": notes}


def render_export_markdown(report: dict[str, Any], locked: Optional[dict[str, Any]] = None) -> str:
    c = report["counts"]
    out = [f"# Audit dari ekspor kemampuan ({report['exported_at']})\n", f"Skill {c['skills']}, server MCP {c['mcp_servers']}, plugin {c['plugins']}, item katalog {c['catalog_items']}, profil subagen {c['profiles']}.\n"]
    if report["errors"]:
        out.append("Bagian yang gagal dibaca saat ekspor: " + ", ".join(sorted(report["errors"])) + "\n")
    out.append("## Server MCP\n")
    out.append(table(["Id", "Status", "Kepercayaan", "Tersambung", "Keadaan", "Jumlah tool", "Butuh kartu"], [[m["id"], m["status"], m["trust"], "ya" if m["connected"] else "tidak", "belum pernah disambungkan" if m["never_connected"] else ("perlu sign-in" if m["needs_sign_in"] else (m["error"] or "ok")), m["tools"], m["tools_needing_approval"]] for m in report["mcp"]]))
    out.append("## Skill\n")
    out.append(table(["Nama", "Aktif", "Sumber", "Dipakai", "Token deskripsi", "Prasyarat kurang"], [[s["name"], "ya" if s["enabled"] and not s["tampered"] else "tidak", s["source"], s["use_count"], s["description_tokens"], ", ".join(s["unmet"]) or "-"] for s in report["skills"]]))
    out.append("## Plugin\n")
    out.append(table(["Nama", "Versi"], [[p["name"], p["version"]] for p in report["plugins"]]))
    if locked:
        out.append("## Profil draf dicocokkan dengan keadaan nyata\n")
        out.append(table(["Profil", "Tool dipertahankan", "Hanya usulan (kartu)", "Skill dipertahankan", "Tool hilang", "Skill hilang", "Skill berganti nama"], [[n["id"], n["kept_tools"], len(n["proposal_only_tools"]), n["kept_skills"], ", ".join(n["missing_tools"]) or "-", ", ".join(n["missing_skills"]) or "-", ", ".join(n["renamed_skills"]) or "-"] for n in locked["notes"]]))
    return "\n".join(out)


# --- keluaran ----------------------------------------------------------------------------------------------------------------


def table(headers: list[str], body: list[list[Any]]) -> str:
    if not body:
        return "_Kosong._\n"
    lines = ["| " + " | ".join(headers) + " |", "|" + "|".join("---" for _ in headers) + "|"]
    lines += ["| " + " | ".join(str(cell).replace("|", "/").replace("\n", " ") for cell in row) + " |" for row in body]
    return "\n".join(lines) + "\n"


def render_markdown(report: dict[str, Any]) -> str:
    c = report["counts"]
    out = [f"# Data audit ekosistem (dibangkitkan, tanggal acuan {report['now']})\n", f"Tool bawaan {c['tools']}, skill {c['skills']}, server MCP {c['mcp_servers']}, plugin {c['plugins']}, baris katalog {c['catalog_rows']}.\n"]
    out.append("## Temuan otomatis\n")
    out.append(table(["Jenis", "Item", "Rincian", "Keputusan (pemilik)"], [[f["kind"], f["item"], f["detail"], ""] for f in report["findings"]]))
    out.append("## Skill\n")
    out.append(table(["Nama", "Aktif", "Sumber", "Lisensi", "Dipakai", "Berhasil", "Umur (hari)", "Token deskripsi", "Prasyarat kurang"], [[s["name"], "ya" if s["enabled"] and not s["tampered"] else "tidak", s["source"], s["license"], s["use_count"], "-" if s["success_rate"] is None else f"{s['success_rate']:.0%}", s["age_days"], s["tokens"], ", ".join(s["unmet"]) or "-"] for s in report["skills"]]))
    out.append("## Tool bawaan\n")
    out.append(table(["Nama", "Peran subagen", "Tingkat", "Kartu", "Pemakaian 90 hari", "Terakhir"], [[t["name"], t["role"], t["tier"] or "-", "ya" if t["card"] else "tidak", t["uses_90d"], t["last_used"][:10] or "-"] for t in report["tools"]]))
    out.append("## Server MCP\n")
    out.append(table(["Id", "Transport", "Tujuan", "Kepercayaan", "Status", "Panggilan tercatat", "Jumlah tool"], [[m["id"], m["transport"], m["target"], m["trust"], m["status"], m["mcp_calls_logged"], m["tools"]] for m in report["mcp"]]))
    out.append("## Plugin\n")
    out.append(table(["Nama", "Versi", "Lisensi", "Sumber", "Skill", "Server"], [[p["name"], p["version"], p["license"], p["source"], p["skills"], p["servers"]] for p in report["plugins"]]))
    out.append("## Katalog\n")
    out.append(table(["Jenis", "Status", "Jumlah"], [[c["kind"], c["review_status"], c["n"]] for c in report["catalog"]]))
    out.append("## Katalog terkurasi (manifes)\n")
    out.append(table(["Id", "Jenis", "Lisensi", "Tier", "Windows", "Commit", "Prasyarat", "Profil disarankan", "Status"], [[k["id"], k["kind"], k["license"], k["tier"], k["windows"], k["pinned"], k["requires"], k["suggested_profiles"], k["state"]] for k in report["curated"]]))
    out.append("## Rahasia (hanya status, tanpa nilai)\n")
    out.append(table(["Nama", "Terisi", "Jumlah"], [[x["name"], "ya" if x["set"] else "tidak", x.get("count", "-")] for x in report["secrets"]]))
    if report.get("live"):
        out.append("## Tool MCP (dari aplikasi yang berjalan)\n")
        out.append(table(["Server", "Tersambung", "Jumlah tool", "Perkiraan token skema", "Butuh kartu"], [[x["id"], "ya" if x["connected"] else "tidak", x["tools"], x["schema_tokens"], x["needs_approval"]] for x in report["live"]]))
    out.append("## Biaya token (deskripsi skill di prompt)\n")
    out.append(table(["Skill", "Perkiraan token"], [[t["name"], t["tokens"]] for t in report["top_skill_description_tokens"]]))
    return "\n".join(out)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", type=Path, default=None, help="folder data Works (bawaan: %%APPDATA%%\\Works atau WORKS_DATA_DIR)")
    parser.add_argument("--now", default=None, help="tanggal acuan YYYY-MM-DD supaya hasil bisa diulang (bawaan: hari ini)")
    parser.add_argument("--out", type=Path, default=None, help="tulis Markdown ke berkas ini (satu-satunya yang ditulis skrip)")
    parser.add_argument("--json", action="store_true", help="keluaran JSON, bukan Markdown")
    parser.add_argument("--api-url", default=None, help="mode hidup: alamat aplikasi yang berjalan, mis. http://127.0.0.1:8000 (satu GET, tidak memulai server MCP)")
    parser.add_argument("--token-env", default="WORKS_API_TOKEN", help="nama variabel lingkungan berisi token API untuk --api-url")
    parser.add_argument("--from-export", type=Path, default=None, help="20.3: laporan dari berkas works-capabilities (Settings > Diagnostics > Export capabilities); tidak membuka database")
    parser.add_argument("--profiles", type=Path, default=None, help="dengan --from-export: berkas profil draf yang dicocokkan dengan keadaan nyata")
    parser.add_argument("--locked-out", type=Path, default=None, help="dengan --profiles: tulis profil final (hanya tool/skill yang ada) ke berkas ini")
    args = parser.parse_args()
    if args.from_export:
        report = report_from_export(json.loads(args.from_export.read_text(encoding="utf-8-sig")))
        locked = lock_profiles(report, json.loads(args.profiles.read_text(encoding="utf-8-sig"))) if args.profiles else None
        if locked and args.locked_out:
            args.locked_out.write_text(json.dumps(locked, indent=1, ensure_ascii=False), encoding="utf-8", newline="\n")
        text = json.dumps({"report": report, "locked": locked}, indent=2, ensure_ascii=False, sort_keys=True) if args.json else render_export_markdown(report, locked)
        if args.out:
            args.out.write_text(text, encoding="utf-8", newline="\n")
        else:
            sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
            print(text)
        return 0
    data_dir = args.data_dir or default_data_dir()
    now = date.fromisoformat(args.now) if args.now else date.today()
    connection = connect_readonly(data_dir)
    try:
        report = build_report(connection, data_dir, now)
        if args.api_url:
            report["live"] = collect_live(args.api_url, os.environ.get(args.token_env, ""))
    finally:
        connection.close()
    text = json.dumps(report, indent=2, ensure_ascii=False, sort_keys=True) if args.json else render_markdown(report)
    if args.out:
        args.out.write_text(text, encoding="utf-8", newline="\n")
    else:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
