import os
import sys
import tempfile
import time
from collections import Counter

tmp = tempfile.mkdtemp(prefix="works-wave1-")
os.environ["WORKS_DATA_DIR"] = os.path.join(tmp, "data")
os.environ["WORKS_SKILLS_DIR"] = os.path.join(tmp, "skills")
sys.path.insert(0, r"D:\VSCode\Works-AI-Agent\services\agent")
from unittest import mock  # noqa: E402

import auto_approve  # noqa: E402
import catalog_feed  # noqa: E402
import mcp_manager  # noqa: E402
from store import catalog, db  # noqa: E402

FEED = os.environ.get("WAVE_FEED", r"C:\Users\user\AppData\Local\Temp\claude\D--VSCode-Works-AI-Agent\46a53ec0-0585-4c9c-97fc-01c971d94d43\scratchpad\wave1_out")  # ubah lewat env WAVE_FEED
db.reset(os.path.join(tmp, "data", "works.db"))
catalog_feed.set_folder(FEED)
catalog_feed.set_auto_enabled(True)
rounds = 0
with mock.patch.object(mcp_manager.manager, "connect", return_value=False):
    while rounds < 4:
        rounds += 1
        auto_approve.reset()
        auto_approve.begin()
        started = time.time()
        out = auto_approve.sync()
        counts = Counter(r["status"] for r in out["results"])
        print(f"round {rounds}: {dict(counts)} in {time.time() - started:.0f}s")
        for r in out["results"]:
            if r["status"] in ("failed", "queued", "invalid", "verified"):
                print("  ", r["id"], r["status"], r["detail"][:200])
        if not counts.get("deferred"):
            break
print("approved auto:", len(catalog.list_auto_approved()))
