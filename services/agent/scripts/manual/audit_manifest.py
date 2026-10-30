"""Audit ekosistem dari MANIFES (20.1 ulang, HANYA BACA, tanpa database): inventaris item katalog (bawaan + folder manifes pemilik) dan tool bawaan, per kategori kemampuan.

Dipakai karena status terpasang di aplikasi pemilik tidak boleh dibaca dari luar (checkpoint §7: DB nyata tidak disentuh). Laporan ini menjelaskan apa yang TERSEDIA
di manifes; status terpasang dan nama tool MCP persis dikunci kemudian dari berkas "Export capabilities" (rencana 20.3 tahap B, ``audit_ekosistem.py --from-export``).
Tidak ada jaringan dan tidak ada berkas .db yang dibuka; hasilnya deterministik untuk folder dan ``--now`` yang sama.

Contoh (dari ``services/agent``):
    .venv/Scripts/python.exe scripts/manual/audit_manifest.py --now 2026-10-30 --out ../../docs/design/audit-ekosistem-2-data.md
    .venv/Scripts/python.exe scripts/manual/audit_manifest.py --feed D:\\folder\\manifes --json
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

# Modul aplikasi dimuat dengan folder data sementara supaya tidak ada yang menyentuh data pemilik.
os.environ.setdefault("WORKS_DATA_DIR", tempfile.mkdtemp(prefix="works-audit-manifest-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import audit_ekosistem as ae  # noqa: E402

AGENT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_FEED = Path(os.environ.get("WORKS_CATALOG_FEED_DIR") or (Path.home() / "Works" / "catalog"))
# G4 = risiko skrip tinggi: hanya persetujuan manual (katalog-kurasi.md, pengecualian 3c)
HIGH_RISK = {"anthropic-web-artifacts-builder", "hermes-pdf", "hermes-microsoft-office"}
# Kategori kemampuan: kata kunci pada id + ringkasan (urutan = prioritas bila cocok lebih dari satu).
CATEGORIES: list[tuple[str, tuple[str, ...]]] = [
    ("google", ("gws-", "google", "gmail")),
    ("dokumen", ("pdf", "docx", "word", "powerpoint", "office", "document", "theme", "humaniz", "writing-for", "comms")),
    ("data", ("excel", "xlsx", "csv", "spreadsheet", "wolfram", "data")),
    ("kode", ("code", "debug", "test", "git", "review", "refactor", "architecture", "api-and", "ci-cd", "security", "performance", "frontend", "deprecation", "observability", "worktree", "branch", "simplif", "claude-md", "mcp-server", "plugin-dev", "sdk", "feature-dev", "commit", "sentry", "semgrep", "gitlab", "circleci", "buildkite", "vercel", "netlify", "cloudflare", "railway", "neon", "postman", "grafana", "datadog", "betterstack")),
    ("perencanaan", ("plan", "spec", "adr", "idea", "brainstorm", "triage", "handoff", "retro", "grill", "domain", "prototype", "shipping", "incremental", "context-engineering", "verification")),
    ("riset", ("research", "arxiv", "search", "wiki", "learn", "knowledge", "docs", "context7", "fetch", "time", "weather", "twilio")),
    ("produktivitas", ("meeting", "weekly", "action-items", "task", "todo", "notion", "obsidian", "trello", "asana", "linear", "clickup", "monday", "todoist", "airtable", "atlassian", "calendly", "craft", "fireflies", "dropbox", "memory", "sequential", "miro")),
    ("kreatif", ("art", "canvas", "design", "figma", "canva", "gamma", "diagram", "artifact", "strava", "alltrails", "hugging")),
]


# Penetapan manual bila kata kunci menyesatkan (mis. "data" di ringkasan Datadog, "docs" di Microsoft Learn).
OVERRIDES = {
    **dict.fromkeys(("betterstack", "datadog", "grafana", "sentry", "neon", "buildkite", "circleci", "cloudflare", "netlify", "railway", "vercel", "gitlab", "postman", "semgrep"), "devops"),
    **dict.fromkeys(("aws-knowledge", "microsoft-learn", "ref-context7", "twilio-docs", "deepwiki", "wolfram", "ref-fetch", "ref-time", "hugging-face", "hermes-arxiv", "openclaw-weather", "brave-search"), "riset"),
    **dict.fromkeys(("notion", "craft", "airtable", "atlassian", "clickup", "linear", "dropbox", "fireflies", "openclaw-notion", "openclaw-obsidian", "openclaw-trello", "ref-memory", "ref-sequential"), "produktivitas"),
    **dict.fromkeys(("gamma", "canva", "figma", "miro"), "kreatif"),
    **dict.fromkeys(("strava", "alltrails"), "gaya-hidup"),
    **dict.fromkeys(("ao-deprecation-and-migration", "ao-performance-optimization", "ao-security-and-hardening", "sp-writing-skills"), "kode"),
    **dict.fromkeys(("sp-dispatching-parallel-agents", "mp-handoff", "sp-writing-plans", "ao-idea-refine", "ao-spec-driven-development"), "perencanaan"),
    **dict.fromkeys(("hermes-weekly-review-planning", "hermes-meeting-action-items", "hermes-document-to-action-items"), "produktivitas"),
}


def category(item: dict[str, Any]) -> str:
    if item["id"] in OVERRIDES:
        return OVERRIDES[item["id"]]
    text = f"{item['id']} {item.get('summary', '')}".lower()
    for name, keys in CATEGORIES:
        if any(key in text for key in keys):
            return name
    return "lain"


def load_items(feed: Path) -> list[dict[str, Any]]:
    sources = [("bawaan", AGENT_DIR / "catalog" / "curated.json")] + [(path.name, path) for path in sorted(feed.glob("*.json"))]
    items = []
    for label, path in sources:
        for entry in json.loads(path.read_text(encoding="utf-8-sig"))["items"]:
            summary = str(entry.get("summary") or "")
            items.append(
                {
                    "source": label,
                    "id": entry["id"],
                    "kind": entry["kind"],
                    "license": entry.get("license", ""),
                    "tier": entry.get("tier"),
                    "windows": entry.get("windows", ""),
                    "bins": list((entry.get("requires") or {}).get("bins") or []),
                    "env": list((entry.get("requires") or {}).get("env") or []),
                    "api_hosts": list(entry.get("api_hosts") or []),
                    "transport": entry.get("transport", ""),
                    "auth": entry.get("auth", ""),
                    "read_tools": list(entry.get("read_tools") or []),
                    "suggested_profiles": list(entry.get("suggested_profiles") or []),
                    "summary": summary,
                    "summary_tokens": ae.tokens(summary),
                    "high_risk": entry["id"] in HIGH_RISK,
                    "cli_only": entry["kind"] == "skill" and bool(set(entry.get("requires", {}).get("bins") or []) - {"curl", "python", "node", "npx", "uvx"}),
                }
            )
    for item in items:
        item["category"] = category(item)
    return items


def overlaps(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    skills = [(i["id"], ae.words(i["summary"])) for i in items if i["kind"] == "skill"]
    found = []
    for index, (a, set_a) in enumerate(skills):
        for b, set_b in skills[index + 1 :]:
            if a.startswith("gws-") and b.startswith("gws-"):
                continue  # ringkasan gws-* berbagi akhiran yang sama; dilaporkan sebagai satu temuan di laporan, bukan 50 pasangan
            score = ae.jaccard(set_a, set_b)
            if score >= ae.OVERLAP_THRESHOLD:
                found.append({"a": a, "b": b, "score": round(score, 2)})
    return found


def build(feed: Path, now: str) -> dict[str, Any]:
    items = load_items(feed)
    tools = ae.collect_tools({})
    by_cat: dict[str, dict[str, int]] = {}
    for item in items:
        by_cat.setdefault(item["category"], {}).setdefault(item["kind"], 0)
        by_cat[item["category"]][item["kind"]] += 1
    return {
        "now": now,
        "counts": {"items": len(items), "by_kind": {k: sum(1 for i in items if i["kind"] == k) for k in sorted({i["kind"] for i in items})}, "tools": len(tools)},
        "by_category": {k: by_cat[k] for k in sorted(by_cat)},
        "items": sorted(items, key=lambda i: (i["category"], i["kind"], i["id"])),
        "tools": tools,
        "overlaps": overlaps(items),
        "selectable_tools": sorted(t["name"] for t in tools if t["role"] == "selectable"),
    }


def markdown(report: dict[str, Any]) -> str:
    out = [f"# Data audit ekosistem dari manifes ({report['now']})", "", "Dihasilkan `scripts/manual/audit_manifest.py` (tanpa DB, tanpa jaringan). Analisis: [audit-ekosistem-2.md](audit-ekosistem-2.md).", ""]
    c = report["counts"]
    out += [f"**{c['items']} item manifes** ({', '.join(f'{v} {k}' for k, v in c['by_kind'].items())}) dan **{c['tools']} tool bawaan**.", "", "## Per kategori", "| Kategori | skill | mcp | plugin |", "|---|---|---|---|"]
    for name, kinds in report["by_category"].items():
        out.append(f"| {name} | {kinds.get('skill', 0)} | {kinds.get('mcp', 0)} | {kinds.get('plugin', 0)} |")
    out += ["", "## Item", "| Kategori | Id | Jenis | Sumber | Lisensi | Prasyarat | Tool baca (MCP) | Catatan | Token ringkasan |", "|---|---|---|---|---|---|---|---|---|"]
    for i in report["items"]:
        notes = []
        if i["high_risk"]:
            notes.append("G4 high, manual")
        if i["cli_only"]:
            notes.append("lewat CLI (`run_shell`)")
        if i["kind"] == "mcp":
            notes.append(f"{i['transport']}{'/' + i['auth'] if i['auth'] and i['auth'] != 'none' else ''}")
        if i["env"]:
            notes.append("env " + ", ".join(i["env"]))
        prereq = ", ".join(i["bins"]) or "-"
        out.append(f"| {i['category']} | `{i['id']}` | {i['kind']} | {i['source']} | {i['license']} | {prereq} | {', '.join(i['read_tools']) or '-'} | {'; '.join(notes) or '-'} | {i['summary_tokens']} |")
    out += ["", "## Tool bawaan", "| Tool | Peran subagen | Tingkat | Kartu |", "|---|---|---|---|"]
    for t in report["tools"]:
        out.append(f"| `{t['name']}` | {t['role']} | {t['tier'] or '-'} | {'ya' if t['card'] else '-'} |")
    out += ["", "## Ringkasan skill yang mirip (Jaccard >= 0.5)", "| A | B | Skor |", "|---|---|---|"] + [f"| `{o['a']}` | `{o['b']}` | {o['score']} |" for o in report["overlaps"]]
    return "\n".join(out) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--feed", type=Path, default=DEFAULT_FEED)
    parser.add_argument("--now", default="2026-10-30")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    report = build(args.feed, args.now)
    text = json.dumps(report, indent=1, ensure_ascii=False, sort_keys=True) if args.json else markdown(report)
    if args.out:
        args.out.write_text(text, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
