"""Seed sapuan 9.9b: percakapan dengan berkas teks, carousel berkode, diagram berisi sintaks salah (menampilkan sumber), blok Python yang bisa dijalankan;
usulan pembaruan skill (berdiff), item katalog, dan baris audit berdetail JSON.

Hanya untuk folder data SEMENTARA yang sudah diisi ``seed_ui_audit.py``; mencetak JSON judul/nama di baris terakhir.

    .venv/Scripts/python.exe -I scripts/manual/seed_p9_9b.py --data-dir <folder sementara>
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_ui_audit import refuse_real_data_dir  # noqa: E402

TITLE = "P99b · Permukaan kode"
FILE_PATH = "ai-generated/seed-p99b/00000000-0000-4000-8000-000000000099.py"
FILE_TEXT = '''import json
from pathlib import Path


def load_report(path: str) -> dict:
    """Baca laporan CI dari berkas JSON."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    return {"passed": data["passed"], "failed": data.get("failed", 0)}


if __name__ == "__main__":
    print(load_report("ci-report.json"))
'''
ANSWER = (
    "Berikut skrip dan ringkasannya.\n\n"
    "```python\n"
    "for i in range(3):\n"
    "    print('baris', i)\n"
    "raise ValueError('galat contoh')\n"
    "```"
)
CAROUSEL = {"type": "carousel", "title": "Langkah pasang", "slides": [{"title": "Pasang", "content": "Jalankan perintah ini.", "stepNumber": 1, "codeBlock": "npm ci --no-audit\nnpm run build\nnpm test -- --run"}, {"title": "Periksa", "content": "Pastikan lulus.", "stepNumber": 2, "codeBlock": "git status --short\ngit log --oneline -3"}]}
DIAGRAM = {"type": "diagram", "title": "Diagram rusak", "content": "graph TD\n  A[Mulai] --> --> B{Cek"}
SKILL_V1 = "---\nname: p99b-skill\ndescription: Ringkas laporan CI harian.\n---\n\n# Ringkas laporan\n\n1. Baca laporan.\n2. Tulis ringkasan satu paragraf.\n"
SKILL_V2 = "---\nname: p99b-skill\ndescription: Ringkas laporan CI harian.\n---\n\n# Ringkas laporan\n\n1. Baca laporan dan log tes.\n2. Tulis ringkasan satu paragraf.\n3. Sebut tes yang gagal.\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True)
    data_dir = Path(parser.parse_args().data_dir)
    refuse_real_data_dir(data_dir)
    os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
    os.environ.pop("WORKS_DB_PATH", None)
    agent_dir = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(agent_dir))
    import catalog_import
    import skills_store
    from store import audit, catalog, db

    db.reset()
    path = db.files_dir() / FILE_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(FILE_TEXT, encoding="utf-8", newline="")
    artifacts = [{"type": "file", "name": "report_loader.py", "size": len(FILE_TEXT.encode()), "mime_type": "text/x-python", "storage_path": FILE_PATH}, CAROUSEL, DIAGRAM]
    conv = db.insert("conversations", {"title": TITLE})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Tunjukkan skrip dan langkah pasang"})
    asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": ANSWER, "parent_id": user["id"], "artifacts": json.dumps(artifacts)})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))

    with tempfile.TemporaryDirectory(prefix="p99b-") as scratch:
        root = Path(scratch)
        v1 = root / "v1" / "p99b-skill"
        v1.mkdir(parents=True)
        (v1 / "SKILL.md").write_text(SKILL_V1, encoding="utf-8")
        staged = skills_store.stage(v1, source="folder")
        assert staged["ok"], staged
        skills_store.approve("p99b-skill")
        v2 = root / "v2" / "p99b-skill"
        v2.mkdir(parents=True)
        (v2 / "SKILL.md").write_text(SKILL_V2, encoding="utf-8")
        staged = skills_store.stage(v2, source="folder")
        assert staged["ok"] and staged["proposal"]["kind"] == "update", staged
        cat = root / "cat" / "p99b-catalog"
        cat.mkdir(parents=True)
        (cat / "SKILL.md").write_text(SKILL_V1.replace("p99b-skill", "p99b-catalog"), encoding="utf-8")
        item = catalog.record("skill", "p99b-catalog", cat, source="git", url="https://example.com/p99b.git", tree_hash="p99bcatalogtreehash0001")
        catalog.set_review_status(item["id"], "queued")
        import shutil

        dest = catalog_import.cache_dir(item["id"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(cat, dest)

    audit.record("run_shell", "write", "allowed", summary="Jalankan tes", detail={"command": "pytest -q", "exit_code": 0, "files": ["tests/test_report.py"]}, conversation_id=conv["id"])
    audit.record("edit_file", "write", "allowed", summary="Edit date.ts", detail={"path": "src/date.ts", "diff": "+ parseISO(value, { in: tz('UTC') })"}, conversation_id=conv["id"])
    print(json.dumps({"title": TITLE, "skill": "p99b-skill", "catalog": "p99b-catalog"}))


if __name__ == "__main__":
    main()
