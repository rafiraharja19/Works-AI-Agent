"""Bantu mengisi satu item ``catalog/curated.json`` (19.1): ambil tepat SHA dari repo asal, hitung ``tree_hash`` seperti yang dihitung ``curated_catalog.install``, dan cetak item JSON.

Tidak mengubah manifes dan tidak dikirim di installer. Hasilnya HARUS ditinjau manusia: ``tier``, ``windows``, ``requires``, dan ``install_hints`` hanya tebakan awal.
Lisensi dibaca dari frontmatter SKILL.md; bila kosong atau di luar daftar yang diizinkan, ``license`` dicetak ``UNKNOWN`` dan manifes akan menolaknya (titik BERHENTI: tanya pemilik).

Contoh:
    cd services/agent
    .venv/Scripts/python.exe scripts/manual/curate_item.py https://github.com/openclaw/openclaw skills/weather <sha-40-hex>
    .venv/Scripts/python.exe scripts/manual/curate_item.py --mcp definisi-server.json   # item MCP: hanya mengisi tree_hash, tanpa jaringan

Item plugin: ``tree_hash`` = ``plugin_store.inspect_plugin(folder)["hash"]`` atas folder paket di SHA yang dipin (tanpa ``.git``).
"""

import argparse
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import curated_catalog  # noqa: E402
import skill_format  # noqa: E402
import skills_store  # noqa: E402


def mcp_main(path: str) -> int:
    """``--mcp berkas.json``: isi ``tree_hash`` item MCP (hash definisi server, 19.2) dan periksa dengan loader manifes. Tidak memakai jaringan."""
    entry = json.loads(Path(path).read_text(encoding="utf-8"))
    entry["kind"] = "mcp"
    entry["tree_hash"] = curated_catalog.manifest_hash(entry)
    try:
        curated_catalog.validate_entry(entry)
    except curated_catalog.CuratedError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    print(json.dumps(entry, indent=2, ensure_ascii=False))
    print("Tinjau tier, windows, dan requires sebelum memasukkannya ke manifes.", file=sys.stderr)
    return 0


def main() -> int:
    if len(sys.argv) == 3 and sys.argv[1] == "--mcp":
        return mcp_main(sys.argv[2])
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("repo", help="URL https:// repo asal")
    parser.add_argument("path", help="folder skill di dalam repo ('' bila di akar)")
    parser.add_argument("commit", help="SHA 40 karakter heksadesimal huruf kecil")
    parser.add_argument("--id", dest="entry_id", help="id item (bawaan: nama skill)")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="works-curate-") as scratch:
        base, commit = skills_store.clone_git(args.repo, Path(scratch), args.path or None, commit=args.commit)
        if not (base / skill_format.SKILL_FILE).is_file():
            print("Folder itu tidak memuat SKILL.md.", file=sys.stderr)
            return 2
        links = skills_store.find_links(base)
        if links:
            print("Tautan simbolik tidak diizinkan: " + ", ".join(links[:3]), file=sys.stderr)
            return 2
        pinned = Path(scratch) / "pinned"
        skills_store._copy_tree(base, pinned)
        name = skills_store._declared_name(pinned)
        named = Path(scratch) / "named" / name  # validasi mensyaratkan nama folder = nama skill; hash tidak bergantung pada nama folder
        skills_store._copy_tree(base, named)
        report = skill_format.validate_skill_dir(named)
        if not report.ok:
            print("Skill tidak valid: " + "; ".join(report.errors[:3]), file=sys.stderr)
            return 2
        license_name = report.license if report.license in curated_catalog.LICENSES else "UNKNOWN"
        item = {
            "id": args.entry_id or name,
            "kind": "skill",
            "repo": args.repo,
            "path": (args.path or "").strip("/"),
            "commit_sha": commit,
            "tree_hash": skill_format.tree_hash(pinned),
            "license": license_name,
            "tier": 3,
            "windows": "ok",
            "requires": {"bins": [], "env": [], "os": []},
            "install_hints": {},
            "api_hosts": [],
        }
    print(json.dumps(item, indent=2, ensure_ascii=False))
    print("Tinjau tier, windows, requires, install_hints, dan api_hosts sebelum memasukkannya ke manifes.", file=sys.stderr)
    if license_name == "UNKNOWN":
        print(f"Lisensi '{report.license}' tidak ada di daftar yang diizinkan: BERHENTI dan tanya pemilik.", file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
