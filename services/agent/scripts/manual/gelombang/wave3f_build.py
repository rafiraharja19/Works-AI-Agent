"""Gelombang 3f: plugin resmi Anthropic bernama panjang yang baru bisa dipasang sejak batas nama 32 karakter (1.9.5): claude-md-management, claude-code-setup.

Tidak dimasukkan (dengan alasan):
* security-guidance dan code-modernization: membawa hooks. Hooks tidak pernah disetujui otomatis dan kebijakan katalog mengecualikan plugin ber-hooks.
* enterprise-search dan product-management (knowledge-work-plugins): .mcp.json-nya membundel 7-16 konektor vendor (Slack, Notion, Atlassian, ...) yang sengaja dikesampingkan pemilik;
  menyetujui plugin mendaftarkan semuanya. Menunggu keputusan pemilik (atau salinan tanpa .mcp.json).

Klon dulu: git -c core.autocrlf=false clone --depth 1 https://github.com/anthropics/claude-plugins-official <REPO>. Ubah REPO dan OUT sesuai mesin.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
import plugin_store  # noqa: E402

REPO = Path(r"D:\tmp-build\w3\cpo")
OUT = Path(r"D:\tmp-build\w3\out3f")
OUT.mkdir(parents=True, exist_ok=True)
URL = "https://github.com/anthropics/claude-plugins-official"
# pr-review-toolkit dikeluarkan setelah inspeksi: isinya subagen (`agents/`) yang tidak didukung Works (diabaikan), tersisa satu perintah yang bergantung padanya.
PICK = [("anthropic-claude-md-management", "claude-md-management"), ("anthropic-claude-code-setup", "claude-code-setup")]

sha = subprocess.check_output(["git", "-C", str(REPO), "rev-parse", "HEAD"], text=True).strip()
items = []
for item_id, name in PICK:
    folder = REPO / "plugins" / name
    info = plugin_store.inspect_plugin(folder)
    print(name, "hash", info["hash"][:12], "skills", [s["name"] for s in info["skills"]], "commands", [c["name"] for c in info["commands"]], "servers", len(info["mcp_servers"]), "hooks", len(info["hooks"]), "ignored", info["ignored"], "warnings", info["warnings"])
    items.append({"id": item_id, "kind": "plugin", "repo": URL, "path": f"plugins/{name}", "commit_sha": sha, "tree_hash": info["hash"], "license": "Apache-2.0", "tier": 2, "windows": "ok",
                  "requires": {"bins": [], "env": [], "os": []}, "summary": info.get("description", "")[:160]})
json.dump({"version": 1, "items": items}, open(OUT / "wave3f-plugins.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("ditulis", len(items), "item pada", sha[:12], "->", OUT)
