"""Seed uji 14c-4 (izin 1 menit) (folder data SEMENTARA): provider openai_compat palsu ke server lokal + folder kerja yang diizinkan.

    .venv/Scripts/python.exe -I apps/desktop/test/izin-kedaluwarsa-seed.py <data-dir> <base-url> <work-dir>
"""
import os
import sys
from pathlib import Path

data_dir, base_url, work_dir = Path(sys.argv[1]).resolve(), sys.argv[2], sys.argv[3]
if "appdata" in str(data_dir).lower() and (data_dir.name.lower() == "works"):
    raise SystemExit("menolak: folder data nyata")
os.environ["WORKS_DATA_DIR"] = str(data_dir)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

import approval_policy  # noqa: E402
import provider_router  # noqa: E402
from store import audit, db  # noqa: E402

db.reset()
assert Path(db.db_path()).resolve().parent == data_dir
provider_router.upsert_provider("fake", "openai_compat", "Fake", base_url, None, True, None)
provider_router.upsert_model("fake-1", "fake", capabilities={"tools": True})
for role in ("agent_step", "light", "chat", "default", "fast", "smart"):
    provider_router.set_role_route(role, ["fake-1"])
audit.add_folder(work_dir, "readwrite")
approval_policy.update_settings({"timeout_minutes": 1})
print("seed ok")
