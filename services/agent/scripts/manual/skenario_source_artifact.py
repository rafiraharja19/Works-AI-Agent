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
    parser.add_argument("--skill", default="github", help="skill biasa (bukan dari plugin) untuk kasus 1; otomatis dipilih bila tidak terpasang")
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
    import run_context  # noqa: PLC0415

    run_context.set_current(run_context.RunContext(task_id="skenario"))  # penanda source hanya dicatat di dalam run, seperti giliran chat nyata

    results: list[tuple[str, str, str]] = []

    def fresh_run() -> None:
        run_context.set_current(run_context.RunContext(task_id="skenario"))  # satu run per kasus, seperti satu giliran chat

    def case(label: str, expected_type: str, expected_name: str, skill: str) -> None:
        fresh_run()
        outcome, _ = tools_skills.dispatch_skill_tool_call("use_skill", {"name": skill})
        loaded = "error" not in outcome
        got = source_of(artifacts)
        ok = loaded and got.get("type") == expected_type and got.get("name") == expected_name
        detail = "use_skill " + ("berhasil" if loaded else f"gagal: {json.dumps(outcome)[:120]}")
        results.append((label, "LULUS" if ok else "GAGAL", f"diharapkan {expected_type}:{expected_name}; didapat {got.get('type')}:{got.get('name')}; {detail}"))

    rows = db.rows("SELECT name, origin FROM agent_skills WHERE enabled = 1 AND disable_model_invocation = 0 ORDER BY name")
    installed = {row["name"] for row in rows if (work / "skills" / row["name"]).is_dir()}

    # Kasus 1: skill biasa terpasang (bukan dari plugin) dimuat lewat use_skill -> source = skill.
    plain = args.skill if args.skill in installed else next((row["name"] for row in rows if row["name"] in installed and not str(row["origin"] or "").startswith("plugin:")), None)
    if plain is None:
        results.append(("skill biasa", "LEWAT", "tidak ada skill non-plugin yang terpasang di data sumber"))
    else:
        case(f"skill {plain}", "skill", plain, plain)

    # Kasus 2: skill milik plugin terpasang (origin plugin:<nama>@<versi>) -> source = plugin dengan nama plugin itu.
    prefix = f"plugin:{args.plugin}@"
    owned = next((row for row in rows if row["name"] in installed and str(row["origin"] or "").startswith(prefix)), None) \
        or next((row for row in rows if row["name"] in installed and str(row["origin"] or "").startswith("plugin:")), None)
    if owned is None:
        results.append(("skill dari plugin", "LEWAT", "tidak ada skill milik plugin yang terpasang di data sumber"))
    else:
        plugin_name = str(owned["origin"])[len("plugin:"):].split("@", 1)[0]
        case(f"skill {owned['name']} dari plugin {plugin_name}", "plugin", plugin_name, owned["name"])

    # Kasus 3 (kontrol): run baru tanpa memuat skill -> artifact tetap berasal dari model.
    fresh_run()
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
