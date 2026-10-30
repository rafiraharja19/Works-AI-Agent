"""Dry-run gerbang verifikasi mesin (1.9.0) atas berkas manifes katalog TANPA mengunduh isi atau menyentuh DB.

Dipakai sebelum menaruh berkas di folder manifes pemilik: menampilkan per item apakah skema sah dan gerbang pra-unduh (sumber, lisensi, paket MCP dipin, umur rilis,
skrip pasang, nama env) lolos. Gerbang isi (injeksi, rahasia, hash, risiko skrip) baru berjalan saat sinkronisasi karena butuh unduhan.

    python scripts/manual/verify_manifest.py path/ke/manifes.json [...]

Butuh internet untuk registri npm/PyPI. Keluar dengan kode 1 bila ada item yang gagal.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import catalog_verify  # noqa: E402
import curated_catalog  # noqa: E402


def main(paths: list[str]) -> int:
    if not paths:
        print(__doc__)
        return 2
    registry = catalog_verify.Registry()
    failed = 0
    print(f"{'file':<24} {'id':<28} {'kind':<7} hasil")
    for name in paths:
        try:
            document = json.loads(Path(name).read_text(encoding="utf-8"))
            items = document["items"]
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print(f"{Path(name).name:<24} {'-':<28} {'-':<7} BERKAS TIDAK BISA DIBACA: {exc}")
            failed += 1
            continue
        for raw in items:
            ident = str(raw.get("id") if isinstance(raw, dict) else "?")
            try:
                entry = curated_catalog.validate_entry(raw)
            except curated_catalog.CuratedError as exc:
                print(f"{Path(name).name:<24} {ident:<28} {'-':<7} SKEMA: {exc}")
                failed += 1
                continue
            report = catalog_verify.verify_entry(entry, registry=registry)
            status = "lolos pra-unduh" if report.passed else "GAGAL: " + report.summary()
            failed += 0 if report.passed else 1
            print(f"{Path(name).name:<24} {ident:<28} {entry['kind']:<7} {status}")
    print(f"\n{failed} item gagal." if failed else "\nSemua item lolos gerbang pra-unduh.")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
