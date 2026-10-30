"""Gelombang 2: plugin resmi Anthropic (Apache-2.0) + MCP jarak jauh OAuth. Uji gerbang, laporkan, tulis ke wave2_out."""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, r"D:\VSCode\Works-AI-Agent\services\agent")
import catalog_verify  # noqa: E402
import curated_catalog  # noqa: E402
import plugin_store  # noqa: E402
import skill_format  # noqa: E402
import skills_store  # noqa: E402

SP = Path(r"C:\Users\user\AppData\Local\Temp\claude\D--VSCode-Works-AI-Agent\46a53ec0-0585-4c9c-97fc-01c971d94d43\scratchpad")
OUT = SP / "wave2_out"
OUT.mkdir(exist_ok=True)
PLUG = SP / "repos" / "plugins"
sha = subprocess.check_output(["git", "-C", str(PLUG), "rev-parse", "HEAD"], text=True).strip()

CAND = ["code-review", "code-simplifier", "feature-dev", "commit-commands", "pr-review-toolkit", "security-guidance", "mcp-server-dev", "plugin-dev", "claude-md-management", "session-report", "skill-creator", "frontend-design", "claude-code-setup", "agent-sdk-dev", "code-modernization"]
plugins, report = [], []
for name in CAND:
    folder = PLUG / "plugins" / name
    if not folder.is_dir():
        report.append((name, "SKIP", "folder tidak ada"))
        continue
    with tempfile.TemporaryDirectory() as tmp:
        pinned = Path(tmp) / "pinned"
        skills_store._copy_tree(folder, pinned)
        try:
            info = plugin_store.inspect_plugin(pinned)
        except plugin_store.PluginError as exc:
            report.append((name, "SKIP", f"inspect: {exc}"))
            continue
        gate = catalog_verify.verify_plugin_info(info, pinned)
        lic = "Apache-2.0"
        entry = {
            "id": re.sub(r"[^a-z0-9-]", "-", f"anthropic-{name}")[:64], "kind": "plugin", "repo": "https://github.com/anthropics/claude-plugins-official",
            "path": f"plugins/{name}", "commit_sha": sha, "tree_hash": info["hash"], "license": lic, "tier": 2, "windows": "ok",
            "requires": {"bins": [], "env": [], "os": []}, "summary": (info["description"] or name)[:240],
        }
        try:
            curated_catalog.validate_entry(entry)
        except curated_catalog.CuratedError as exc:
            report.append((name, "SKIP", f"manifest: {exc}"))
            continue
        ok = gate.passed
        report.append((name, "OK" if ok else "FAIL", f"skills={len(info['skills'])} cmds={len(info['commands'])} hooks={len(info['hooks'])} mcp={len(info['mcp_servers'])} " + ("" if ok else gate.summary())))
        if ok:
            plugins.append(entry)

hermes = SP / "repos" / "hermes"
hsha = subprocess.check_output(["git", "-C", str(hermes), "rev-parse", "HEAD"], text=True).strip()
OAUTH = {
    "notion": "Read and edit your Notion pages and databases.", "todoist": "Manage your Todoist tasks and projects.", "linear": "Search and update Linear issues and projects.",
    "asana": "Work with Asana tasks and projects.", "clickup": "Work with ClickUp tasks, docs and goals.", "atlassian": "Jira and Confluence: issues, pages and search.",
    "airtable": "Read and update Airtable bases.", "monday": "Work with monday.com boards and items.", "miro": "Read and create content on Miro boards.",
    "calendly": "Check and manage Calendly scheduling.", "dropbox": "Search and read files in your Dropbox.", "craft": "Read and write your Craft documents.",
    "fireflies": "Search meeting transcripts and summaries from Fireflies.", "sentry": "Look into Sentry errors and issues.", "semgrep": "Scan code for security issues with Semgrep.",
    "gitlab": "GitLab projects, merge requests and issues.", "hugging_face": "Search models, datasets and papers on Hugging Face.", "figma": "Read Figma designs and design context.",
    "canva": "Create and edit designs in Canva.", "gamma": "Generate presentations and documents in Gamma.", "grafana": "Query Grafana dashboards, logs and metrics.",
    "datadog": "Look into Datadog monitors, logs and metrics.", "betterstack": "Better Stack uptime and incident data.", "circleci": "Inspect CircleCI pipelines and failures.",
    "buildkite": "Inspect Buildkite pipelines and builds.", "postman": "Work with Postman collections and APIs.", "vercel": "Vercel projects and deployments.",
    "netlify": "Netlify sites and deploys.", "cloudflare": "Cloudflare account, Workers and DNS.", "railway": "Railway projects and deployments.", "neon": "Neon Postgres projects and branches.",
    "strava": "Your Strava activities and stats.", "alltrails": "Find hiking and trail information on AllTrails.",
}
mcps = []
for name, summary in OAUTH.items():
    text = (hermes / "optional-mcps" / name / "manifest.yaml").read_text(encoding="utf-8")
    url = re.search(r'^\s*url:\s*"?([^"\s]+)"?', text, re.M).group(1)
    auth = re.search(r"^auth:\s*\n\s*type:\s*(\w+)", text, re.M).group(1)
    host = re.sub(r"^https?://([^/:?]+).*$", r"\1", url).lower()
    sid = re.sub(r"[^a-z0-9-]", "-", name.lower())[:32]
    entry = {
        "id": sid, "kind": "mcp", "repo": "https://github.com/NousResearch/hermes-agent", "path": f"optional-mcps/{name}", "commit_sha": hsha, "license": "MIT",
        "tier": 2, "windows": "ok", "transport": "http", "url": url, "auth": auth, "requires": {"bins": [], "env": [], "os": []}, "api_hosts": [host],
        "summary": summary + " Sign in with your own account; every tool call asks you first.", "suggested_profiles": [],
    }
    entry["tree_hash"] = curated_catalog.manifest_hash(entry)
    try:
        curated_catalog.validate_entry(entry)
    except curated_catalog.CuratedError as exc:
        report.append((sid, "SKIP", f"manifest: {exc}"))
        continue
    gate = catalog_verify.verify_entry(entry)
    report.append((sid, "OK" if gate.passed else "FAIL", f"{auth} {url}" + ("" if gate.passed else " " + gate.summary())))
    if gate.passed:
        mcps.append(entry)

for row in report:
    print(*row, sep=" | ")
(OUT / "wave2-plugins.json").write_text(json.dumps({"version": 1, "items": plugins}, indent=1, ensure_ascii=False), encoding="utf-8")
(OUT / "wave2-mcp-oauth.json").write_text(json.dumps({"version": 1, "items": mcps}, indent=1, ensure_ascii=False), encoding="utf-8")
print(f"\nplugins {len(plugins)}, mcp {len(mcps)}")
