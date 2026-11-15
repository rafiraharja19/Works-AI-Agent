"""Seed run agent coding (repo git sementara + worktree dengan perubahan) ke WORKS_DATA_DIR sementara. Pakai: python -I seed.py <data-dir>"""
import os, subprocess, sys, tempfile
from pathlib import Path

data_dir = Path(sys.argv[1])
os.environ["WORKS_DATA_DIR"] = str(data_dir)
agent = Path(__file__).resolve().parents[3] / "services" / "agent"
sys.path.insert(0, str(agent))
from store import agent_runs  # noqa: E402
import worktrees  # noqa: E402

repo = Path(tempfile.mkdtemp(prefix="works-l47a-repo-"))
git = lambda *a, cwd=repo: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=cwd, check=True, capture_output=True)
git("init", "-q"); git("config", "core.autocrlf", "false")
(repo / "export.py").write_text("def export(rows):\n    return rows\n", encoding="utf-8")
git("add", "."); git("commit", "-qm", "init"); git("update-index", "--refresh")
from store import audit  # noqa: E402
audit.add_folder(str(repo), "readwrite")
wt = worktrees.create(str(repo))
(Path(wt["path"]) / "export.py").write_text("def export(rows):\n    return [dict(r) for r in rows]\n", encoding="utf-8")
run = agent_runs.create("claude", str(repo), wt, "Refactor modul ekspor")
agent_runs.finish(run["id"], "completed", summary="1 file changed")
print("seeded", run["id"])
