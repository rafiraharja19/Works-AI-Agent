"""Uji nyata 15.9-d (butuh Docker dan citra python:3.12-slim): skrip skill di kontainer sungguhan. Jalankan: python scripts/manual/live_skill_sandbox.py

Harapan: argumen utuh (tanpa shell), cwd /workspace, uid 1000, tulis ke folder skill gagal (OSError), jaringan gagal (gaierror), Bash berjalan."""
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
scratch = Path(tempfile.mkdtemp(prefix="live-sandbox-"))
os.environ["WORKS_DATA_DIR"] = str(scratch / "data")
os.environ["WORKS_SKILLS_DIR"] = str(scratch / "skills")

import skill_sandbox  # noqa: E402
import skills_store as ss  # noqa: E402
from store import db  # noqa: E402

db.reset(":memory:")
src = scratch / "src" / "probe"
(src / "scripts").mkdir(parents=True)
(src / "SKILL.md").write_text("---\nname: probe\ndescription: Probe the sandbox.\n---\n\n# Probe\n", encoding="utf-8")
(src / "scripts" / "probe.py").write_text(
    "import os, socket, sys, json\n"
    "out = {'argv': sys.argv[1:], 'cwd': os.getcwd(), 'uid': os.getuid(), 'env_keys': sorted(k for k in os.environ if 'KEY' in k or 'TOKEN' in k)}\n"
    "try:\n    open('/workspace/scripts/new.txt', 'w').write('x'); out['write'] = 'allowed'\nexcept OSError as e:\n    out['write'] = type(e).__name__\n"
    "try:\n    socket.create_connection(('example.com', 80), timeout=3); out['net'] = 'reachable'\nexcept OSError as e:\n    out['net'] = type(e).__name__\n"
    "print(json.dumps(out))\n",
    encoding="utf-8",
)
(src / "scripts" / "hello.sh").write_text("echo \"bash $1\"\n", encoding="utf-8")
staged = ss.stage(src, source="folder", origin=str(src))
assert staged["ok"], staged
ss.approve("probe")
for script, args in (("scripts/probe.py", ["a b", "x;echo PWNED"]), ("scripts/hello.sh", ["world"])):
    result = skill_sandbox.run_script("probe", script, args)
    print(script, "->", {k: result.get(k) for k in ("ok", "exit_code", "stdout", "stderr", "error", "message", "image", "network")})
