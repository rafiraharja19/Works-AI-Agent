"""Seed L4.7b: satu entri audit berdetail JSON ke WORKS_DATA_DIR sementara. Pakai: python -I seed.py <data-dir>"""
import os, sys
from pathlib import Path

data_dir = Path(sys.argv[1])
os.environ["WORKS_DATA_DIR"] = str(data_dir)
agent = Path(__file__).resolve().parents[3] / "services" / "agent"
sys.path.insert(0, str(agent))
from store import audit  # noqa: E402

audit.record("write_file", "write", "allowed", summary="Wrote a report", detail={"file_path": "D:/Docs/report.md", "bytes": 2048, "options": {"overwrite": False, "encoding": "utf-8"}})
print("audit ok")
