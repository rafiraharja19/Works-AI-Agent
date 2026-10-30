"""Gerbang verifikasi mesin untuk item katalog yang disetujui otomatis (1.9.0). Satu gerbang gagal = item TIDAK disetujui otomatis (tetap antre manual).

Fungsi murni dengan pemeriksaan jaringan yang dapat disuntik (``Registry``) supaya bisa diuji tanpa internet:

* ``verify_entry``: sebelum apa pun diunduh. Sumber (G1), lisensi (G2), MCP: paket dipin, umur rilis, tanpa skrip pasang, env tidak melanggar aturan rahasia Works, jarak jauh https (G8).
* ``verify_skill_copy``: atas salinan yang dinilai. Injeksi (G5), rahasia (G6), risiko skrip (G4), tautan (G7).
* ``verify_plugin_info``: atas hasil ``plugin_store.inspect_plugin``. Tanpa hooks, tiap server MCP di dalamnya lolos G8 (G9), skill di dalamnya lolos G5/G6.
* ``check_conflict``: bentrok nama dengan yang sudah terpasang (G10).

Hasil tiap pemeriksaan dicatat per gerbang (``Report``) dan disimpan di ``catalog_items.verification``.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Optional

import curated_catalog
import injection_scan
import secret_patterns
import skill_format
from store import mcp as mcp_store

MIN_RELEASE_AGE = timedelta(days=14)
MAX_RISK = "medium"
_RISK_ORDER = {"low": 0, "medium": 1, "high": 2}
_GITHUB = re.compile(r"^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(\.git)?/?$")
_PIN = re.compile(r"^(?P<name>(?:@[A-Za-z0-9_.-]+/)?[A-Za-z0-9_.-]+)(?:@|==)(?P<version>\d+\.\d+\.\d+[A-Za-z0-9.+-]*)$")
_INSTALL_SCRIPTS = ("preinstall", "install", "postinstall")
_FETCH_LIMIT = 25 * 1024 * 1024


@dataclass
class Gate:
    code: str
    ok: bool
    detail: str = ""


@dataclass
class Report:
    gates: list[Gate] = field(default_factory=list)

    def add(self, code: str, ok: bool, detail: str = "") -> bool:
        self.gates.append(Gate(code, ok, detail))
        return ok

    @property
    def passed(self) -> bool:
        return all(gate.ok for gate in self.gates)

    def failed(self) -> list[Gate]:
        return [gate for gate in self.gates if not gate.ok]

    def merge(self, other: "Report") -> "Report":
        self.gates.extend(other.gates)
        return self

    def to_json(self) -> str:
        return json.dumps({"passed": self.passed, "gates": [{"code": g.code, "ok": g.ok, "detail": g.detail[:300]} for g in self.gates]}, ensure_ascii=False)

    def summary(self) -> str:
        bad = self.failed()
        return "passed all gates" if not bad else "; ".join(f"{g.code}: {g.detail}" for g in bad)[:500]


# --- registri paket (jaringan; disuntik pada uji) -------------------------------------------------------------------------


class Registry:
    """Pencarian metadata paket. ``npm`` dan ``pypi`` mengembalikan ``{"published": datetime|None, "scripts": [...], "wheel": bool}`` atau ``None`` bila paket/versi tidak ada."""

    def _get(self, url: str) -> Optional[dict[str, Any]]:
        request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "works-catalog-verify"})
        try:
            with urllib.request.urlopen(request, timeout=20) as response:  # noqa: S310 - host tetap registry.npmjs.org / pypi.org
                data = response.read(_FETCH_LIMIT + 1)
        except (urllib.error.URLError, OSError, ValueError):
            return None
        if len(data) > _FETCH_LIMIT:
            return None
        try:
            parsed = json.loads(data)
        except ValueError:
            return None
        return parsed if isinstance(parsed, dict) else None

    @staticmethod
    def _time(value: Any) -> Optional[datetime]:
        try:
            return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return None

    def npm(self, name: str, version: str) -> Optional[dict[str, Any]]:
        packument = self._get("https://registry.npmjs.org/" + name.replace("/", "%2F"))
        if not packument or version not in (packument.get("versions") or {}):
            return None
        scripts = (packument["versions"][version].get("scripts") or {})
        return {"published": self._time((packument.get("time") or {}).get(version)), "scripts": [key for key in _INSTALL_SCRIPTS if key in scripts], "wheel": True}

    def pypi(self, name: str, version: str) -> Optional[dict[str, Any]]:
        document = self._get(f"https://pypi.org/pypi/{name}/{version}/json")
        if not document:
            return None
        files = document.get("urls") or []
        times = [self._time(item.get("upload_time_iso_8601")) for item in files]
        return {"published": min((t for t in times if t), default=None), "scripts": [], "wheel": any(item.get("packagetype") == "bdist_wheel" for item in files)}


# --- G1/G2/G8: sebelum unduh -----------------------------------------------------------------------------------------------


def package_spec(command: str, args: list[str]) -> Optional[tuple[str, str, str]]:
    """``(ekosistem, nama, versi)`` dari peluncur ``npx``/``uvx`` yang dipin persis, atau ``None``."""
    launcher = (command or "").strip().lower()
    if launcher not in ("npx", "npx.cmd", "uvx", "uvx.exe"):
        return None
    for arg in args:
        match = _PIN.match(arg)
        if match:
            return ("npm" if launcher.startswith("npx") else "pypi"), match.group("name"), match.group("version")
    return None


def check_stdio(report: Report, label: str, command: str, args: list[str], registry: Registry, now: datetime) -> None:
    spec = package_spec(command, list(args))
    if spec is None:
        report.add("G8", False, f"{label}: the command must be npx or uvx with an exact pinned version")
        return
    ecosystem, name, version = spec
    info = registry.npm(name, version) if ecosystem == "npm" else registry.pypi(name, version)
    if info is None:
        report.add("G8", False, f"{label}: {ecosystem} package {name}@{version} was not found in the registry")
        return
    published = info.get("published")
    if published is not None and published.tzinfo is None:
        published = published.replace(tzinfo=timezone.utc)
    if published is None or now - published < MIN_RELEASE_AGE:
        report.add("G8", False, f"{label}: {name}@{version} was published less than {MIN_RELEASE_AGE.days} days ago or has no publish date")
        return
    if info.get("scripts"):
        report.add("G8", False, f"{label}: {name}@{version} runs install scripts ({', '.join(info['scripts'])})")
        return
    if ecosystem == "pypi" and not info.get("wheel"):
        report.add("G8", False, f"{label}: {name}=={version} has no wheel (it would build code on install)")
        return
    report.add("G8", True, f"{label}: {ecosystem} {name}@{version} pinned, old enough, no install scripts")


def check_http(report: Report, label: str, url: Optional[str], auth: str) -> None:
    if not isinstance(url, str) or not url.startswith("https://"):
        report.add("G8", False, f"{label}: a remote server needs an https url")
    elif auth not in ("none", "oauth"):
        report.add("G8", False, f"{label}: auth must be none or oauth")
    else:
        report.add("G8", True, f"{label}: https server ({auth})")


def check_env_names(report: Report, label: str, names: list[str]) -> None:
    bad = [name for name in names if secret_patterns.denied_ref_reason(f"env:{name}")]
    report.add("G8", not bad, f"{label}: environment names that map to Works secrets: {', '.join(bad)}" if bad else f"{label}: environment names are allowed")


def verify_entry(entry: dict[str, Any], *, registry: Optional[Registry] = None, now: Optional[datetime] = None) -> Report:
    report = Report()
    registry = registry or Registry()
    now = now or datetime.now(timezone.utc)
    report.add("G1", bool(_GITHUB.match(entry["repo"])), "source is a github.com repository pinned to a full commit" if _GITHUB.match(entry["repo"]) else "the source must be a github.com repository")
    report.add("G2", entry["license"] in curated_catalog.LICENSES, f"license {entry['license']}")
    if entry["kind"] == "mcp":
        label = entry["id"]
        check_env_names(report, label, entry["requires"]["env"])
        if entry["transport"] == "stdio":
            check_stdio(report, label, entry.get("command") or "", list(entry.get("args") or []), registry, now)
        else:
            check_http(report, label, entry.get("url"), entry.get("auth") or "none")
    return report


# --- G10: bentrok dengan yang sudah terpasang ------------------------------------------------------------------------------


def check_conflict(kind: str, name: str, tree_hash: str) -> Optional[str]:
    """Alasan bentrok, atau ``None``. Skill/server dengan nama sama yang sudah dimiliki pemilik tidak pernah ditimpa oleh persetujuan otomatis."""
    import plugin_store
    import skills_store

    if kind == "skill":
        existing = skills_store.get(name)
        if existing is not None and existing.get("content_hash") != tree_hash:
            return f"a skill named '{name}' is already installed with different content"
    elif kind == "mcp":
        if mcp_store.get(name) is not None:
            return f"an MCP server named '{name}' already exists"
    elif kind == "plugin":
        existing_plugin = plugin_store.get(name)
        if existing_plugin is not None and existing_plugin.get("content_hash") != tree_hash:
            return f"a plugin named '{name}' is already installed with different content"
    return None


# --- G4/G5/G6/G7: isi skill -------------------------------------------------------------------------------------------------


def _text_files(folder: Path) -> list[Path]:
    return [p for p in sorted(folder.rglob("*")) if p.is_file() and p.stat().st_size <= 512 * 1024]


def verify_skill_copy(folder: Path, item: Optional[dict[str, Any]] = None, *, label: str = "skill") -> Report:
    """Pemeriksaan atas salinan yang dinilai: injeksi pada SKILL.md, rahasia di semua teks, risiko skrip (bila ``item`` baris katalog diberikan), tanpa tautan."""
    report = Report()
    links = [p for p in folder.rglob("*") if p.is_symlink()]
    report.add("G7", not links, f"{label}: no symlinks" if not links else f"{label}: contains symlinks")
    skill_file = folder / skill_format.SKILL_FILE
    text = skill_file.read_text(encoding="utf-8", errors="replace") if skill_file.is_file() else ""
    lines = injection_scan.injection_lines(text)
    report.add("G5", not lines, f"{label}: SKILL.md has no instruction-steering text" if not lines else f"{label}: SKILL.md has steering text on lines {lines[:5]}")
    leaks = []
    for path in _text_files(folder):
        try:
            content = path.read_text(encoding="utf-8", errors="strict")
        except (UnicodeDecodeError, OSError):
            continue
        leaks.extend(f"{path.name}:{number}" for number, _ in secret_patterns.find_secrets(content, allow_placeholders=True))
    report.add("G6", not leaks, f"{label}: no embedded secrets" if not leaks else f"{label}: possible secrets at {', '.join(leaks[:3])}")
    if item is not None:
        risk = str(item.get("risk") or "high")
        ok = _RISK_ORDER.get(risk, 2) <= _RISK_ORDER[MAX_RISK] and not ({"secret_env"} & set(item.get("categories") or []))
        report.add("G4", ok, f"{label}: script risk {risk}" if ok else f"{label}: script risk {risk} (categories: {', '.join(item.get('categories') or [])})")
    return report


# --- G9: plugin -------------------------------------------------------------------------------------------------------------


def verify_plugin_info(info: dict[str, Any], root: Path, *, registry: Optional[Registry] = None, now: Optional[datetime] = None) -> Report:
    report = Report()
    registry = registry or Registry()
    now = now or datetime.now(timezone.utc)
    hooks = info.get("hooks") or []
    report.add("G9", not hooks, "the plugin has no hooks" if not hooks else f"the plugin declares {len(hooks)} hook(s); hooks are never approved automatically")
    for server in info.get("mcp_servers") or []:
        label = f"{info['name']}/{server['id']}"
        check_env_names(report, label, sorted((server.get("env_refs") or {}).keys()))
        bad_refs = secret_patterns.denied_env_refs(server.get("env_refs"))
        if bad_refs:
            report.add("G8", False, f"{label}: environment mappings to Works secrets: {', '.join(bad_refs)}")
        if server["transport"] == "stdio":
            check_stdio(report, label, server.get("command") or "", list(server.get("args") or []), registry, now)
        else:
            check_http(report, label, server.get("url"), "none")
    skills_root = root / "skills"
    for skill in info.get("skills") or []:
        folder = skills_root / skill["name"]
        if folder.is_dir():
            report.merge(verify_skill_copy(folder, label=f"{info['name']}/{skill['name']}"))
    return report


Check = Callable[..., Report]
