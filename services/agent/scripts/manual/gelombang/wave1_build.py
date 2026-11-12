"""Susun manifes gelombang 1 yang terpilih dari hasil wave1.py + MCP jarak jauh tanpa auth (Hermes optional-mcps)."""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, r"D:\VSCode\Works-AI-Agent\services\agent")
import curated_catalog  # noqa: E402

SP = Path(r"C:\Users\user\AppData\Local\Temp\claude\D--VSCode-Works-AI-Agent\46a53ec0-0585-4c9c-97fc-01c971d94d43\scratchpad")
OUT = SP / "wave1_out"
OUT.mkdir(exist_ok=True)

KEEP = {
    "sp-dispatching-parallel-agents", "sp-finishing-a-development-branch", "sp-receiving-code-review", "sp-requesting-code-review", "sp-systematic-debugging",
    "sp-test-driven-development", "sp-using-git-worktrees", "sp-verification-before-completion", "sp-writing-plans", "sp-writing-skills",
    "ao-api-and-interface-design", "ao-ci-cd-and-automation", "ao-code-review-and-quality", "ao-code-simplification", "ao-context-engineering",
    "ao-deprecation-and-migration", "ao-documentation-and-adrs", "ao-frontend-ui-engineering", "ao-git-workflow-and-versioning", "ao-idea-refine",
    "ao-incremental-implementation", "ao-observability-and-instrumentation", "ao-performance-optimization", "ao-planning-and-task-breakdown",
    "ao-security-and-hardening", "ao-shipping-and-launch", "ao-spec-driven-development",
    "mp-improve-codebase-architecture", "mp-to-spec", "mp-triage", "mp-retro", "mp-grill-me", "mp-handoff", "mp-writing-for-agents", "mp-domain-modeling",
    "mp-prototype", "mp-research",
}
SUGGESTED = {
    "sp-": ["coder"], "ao-": ["coder"], "mp-": ["coder"],
}

doc = json.loads((SP / "wave1_skills.json").read_text(encoding="utf-8"))
skills = []
for entry in doc["items"]:
    if entry["id"] not in KEEP:
        continue
    skills.append(entry)
missing = KEEP - {e["id"] for e in skills}
print("skills:", len(skills), "missing:", sorted(missing))

hermes_sha = subprocess.check_output(["git", "-C", str(SP / "repos" / "hermes"), "rev-parse", "HEAD"], text=True).strip()
REMOTE = [
    ("deepwiki", "https://mcp.deepwiki.com/mcp", "mcp.deepwiki.com", "Ask questions about any public GitHub repository through Devin's DeepWiki. No account needed. Results come from a remote service and are treated as untrusted."),
    ("microsoft-learn", "https://learn.microsoft.com/api/mcp", "learn.microsoft.com", "Official Microsoft, Azure and .NET documentation and code samples. No account needed."),
    ("aws-knowledge", "https://knowledge-mcp.global.api.aws", "knowledge-mcp.global.api.aws", "Authoritative AWS documentation, API references and best practices. No account needed."),
    ("twilio-docs", "https://mcp.twilio.com/docs", "mcp.twilio.com", "Search the official Twilio documentation. No account needed."),
    ("wolfram", "https://agenttools.wolfram.com/mcp", "agenttools.wolfram.com", "Wolfram computation and knowledge for exact math, units and facts. No account needed."),
]
mcps = []
for name, url, host, summary in REMOTE:
    entry = {
        "id": name, "kind": "mcp", "repo": "https://github.com/NousResearch/hermes-agent", "path": f"optional-mcps/{name}", "commit_sha": hermes_sha,
        "license": "MIT", "tier": 2, "windows": "ok", "transport": "http", "url": url, "auth": "none",
        "requires": {"bins": [], "env": [], "os": []}, "api_hosts": [host], "summary": summary, "suggested_profiles": [],
    }
    entry["tree_hash"] = curated_catalog.manifest_hash(curated_catalog.validate_entry({**entry, "tree_hash": "0" * 64}) if False else {**entry, "kind": "mcp"})
    curated_catalog.validate_entry(entry)
    mcps.append(entry)

(OUT / "wave1-skills.json").write_text(json.dumps({"version": 1, "items": skills}, indent=1, ensure_ascii=False), encoding="utf-8")
(OUT / "wave1-mcp.json").write_text(json.dumps({"version": 1, "items": mcps}, indent=1, ensure_ascii=False), encoding="utf-8")
print("mcp:", len(mcps), "->", OUT)
