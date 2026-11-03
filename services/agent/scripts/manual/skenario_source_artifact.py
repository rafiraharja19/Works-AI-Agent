"""Skenario N14b-13: artifact web-app yang dibuat setelah memakai skill/plugin terpasang harus membawa `source` yang benar (14b.B3f).

Tanpa AI dan tanpa jaringan. Memakai skill dan plugin yang BENAR-BENAR terpasang (disalin read-only dari folder data nyata ke folder sementara),
memuatnya lewat jalur produksi `tools_skills.dispatch_skill_tool_call("use_skill", ...)`, lalu memvalidasi tag `<artifact type="web-app">`
seperti yang dilakukan pipeline setelah model menulis jawaban. Mengharapkan `source.type == "skill"` / `"plugin"` dan `name` = nama skill/plugin.

Pakai:  .venv/Scripts/python.exe -I scripts/manual/skenario_source_artifact.py [--data <folder data sumber>] [--db <salinan works.db>] [--skill nama] [--plugin nama]
Bawaan `--data` = %APPDATA%\\Works (hanya dibaca: `skills/` dan `plugins/` disalin; `works.db` TIDAK disentuh). Keluar 0 bila semua kasus lulus, 1 bila ada yang gagal.
"""

import argparse
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AGENT_DIR))

BODY = "<div>hello</div>"


def source_of(artifacts) -> dict:  # type: ignore[no-untyped-def]
    payload = artifacts.validate_artifact_tag("web-app", "Scenario app", BODY)
    return payload.source.model_dump() if payload is not None and payload.source is not None else {}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default=str(Path(os.environ.get("APPDATA", "")) / "Works"))
    parser.add_argument("--db", default=None, help="salinan works.db (mis. cadangan di backups/) agar skill/plugin terdaftar; disalin, tidak diubah")
    parser.add_argument("--skill", default="frontend-design")
    parser.add_argument("--plugin", default="frontend-design")
    args = parser.parse_args()

    source_dir = Path(args.data)
    work = Path(tempfile.mkdtemp(prefix="skenario-source-"))
    os.environ["WORKS_DATA_DIR"] = str(work)
    if args.db:
        shutil.copyfile(args.db, work / "works.db")
    for name in ("skills", "plugins"):
        if (source_dir / name).is_dir():
            shutil.copytree(source_dir / name, work / name)

    import artifacts  # noqa: PLC0415 - setelah WORKS_DATA_DIR diset
    import tools_skills
    from store import db

    assert Path(db.db_path()).resolve().parent == work.resolve(), "DB harus berada di folder sementara"
    db.connection()

    results: list[tuple[str, str, str]] = []

    def case(label: str, expected_type: str, expected_name: str, ran: bool, detail: str) -> None:
        got = source_of(artifacts)
        ok = ran and got.get("type") == expected_type and got.get("name") == expected_name
        results.append((label, "LULUS" if ok else "GAGAL", f"diharapkan {expected_type}:{expected_name}; didapat {got.get('type')}:{got.get('name')}; {detail}"))

    # Kasus 1: skill terpasang (mis. frontend-design) dimuat lewat use_skill, lalu artifact web-app dibuat.
    skill_dir = work / "skills" / args.skill
    if not skill_dir.is_dir():
        results.append((f"skill {args.skill}", "LEWAT", "skill tidak terpasang di folder data sumber"))
    else:
        outcome, _ = tools_skills.dispatch_skill_tool_call("use_skill", {"name": args.skill})
        loaded = "error" not in outcome
        case(f"skill {args.skill}", "skill", args.skill, loaded, "use_skill " + ("berhasil" if loaded else f"gagal: {json.dumps(outcome)[:120]}"))

    # Kasus 2: skill milik plugin terpasang (folder plugins/<plugin>/skills/<skill>), dimuat lewat use_skill bila terdaftar sebagai skill.
    plugin_dir = work / "plugins" / args.plugin
    plugin_skills = sorted(path.name for path in (plugin_dir / "skills").iterdir() if path.is_dir()) if (plugin_dir / "skills").is_dir() else []
    if not plugin_skills:
        results.append((f"plugin {args.plugin}", "LEWAT", "plugin tidak terpasang atau tanpa skill di folder data sumber"))
    else:
        outcome, _ = tools_skills.dispatch_skill_tool_call("use_skill", {"name": plugin_skills[0]})
        loaded = "error" not in outcome
        case(f"plugin {args.plugin} (skill {plugin_skills[0]})", "plugin", args.plugin, loaded, "use_skill " + ("berhasil" if loaded else f"gagal: {json.dumps(outcome)[:120]}"))

    # Kasus 3 (kontrol): tanpa skill/plugin, artifact tetap berasal dari model.
    got = source_of(artifacts)
    results.append(("tanpa skill/plugin", "LULUS" if got == {"type": "model", "name": "AI model"} else "GAGAL", f"didapat {got}"))

    failed = False
    for label, status, detail in results:
        print(f"[{status}] {label}: {detail}")
        failed = failed or status == "GAGAL"
    db.close()
    shutil.rmtree(work, ignore_errors=True)
    print("HASIL:", "GAGAL" if failed else "LULUS")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
