"""Tanda tangan manifes katalog (HANYA pemilik; tidak ikut installer). Kunci pribadi TIDAK PERNAH masuk repo dan tidak dibaca oleh agent.

Langkah sekali saja (di komputer Anda, folder di luar repo, mis. ``%USERPROFILE%\\works-keys``):
    cd services/agent
    .venv/Scripts/python.exe scripts/manual/sign_manifest.py keygen --out %USERPROFILE%\\works-keys\\catalog-signing.key
    -> mencetak kunci PUBLIK (base64). Berikan kunci publik itu kepada saya untuk ditempel di ``catalog_manifest.PUBLIC_KEYS_B64`` lalu dirilis. Cadangkan berkas kunci pribadi.

Setiap kali daftar berubah (nomor ``--sequence`` harus selalu NAIK):
    .venv/Scripts/python.exe scripts/manual/sign_manifest.py sign --manifest catalog/curated.json --key %USERPROFILE%\\works-keys\\catalog-signing.key --sequence 2 --out manifest.json
    .venv/Scripts/python.exe scripts/manual/sign_manifest.py verify --file manifest.json --public-key <kunci-publik>
    npx wrangler r2 object put works-updates/catalog/manifest.json --file manifest.json --content-type application/json --remote
Lalu di Works: Knowledge > Catalog > Recommended > Refresh list.
"""

import argparse
import base64
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from cryptography.hazmat.primitives import serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey  # noqa: E402

import catalog_manifest  # noqa: E402


def keygen(out: Path) -> int:
    if out.exists():
        print(f"Menolak menimpa {out}. Pilih nama lain.", file=sys.stderr)
        return 2
    key = Ed25519PrivateKey.generate()
    raw = key.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption())
    out.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="ascii") as handle:
        handle.write(base64.b64encode(raw).decode("ascii") + "\n")
    public = base64.b64encode(key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)).decode("ascii")
    print(f"Kunci pribadi disimpan di {out} (JANGAN dibagikan, JANGAN masuk repo; cadangkan).")
    print("Kunci PUBLIK (aman dibagikan):")
    print(public)
    return 0


def sign(manifest: Path, key_file: Path, sequence: int, out: Path) -> int:
    document = json.loads(manifest.read_text(encoding="utf-8"))
    import curated_catalog

    curated_catalog.parse(document)  # menolak manifes yang tidak valid sebelum ditandatangani
    key = Ed25519PrivateKey.from_private_bytes(base64.b64decode(key_file.read_text(encoding="ascii").strip()))
    issued_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = {k: v for k, v in document.items() if k != "sequence"}
    signature = base64.b64encode(key.sign(catalog_manifest.canonical(body, sequence, issued_at))).decode("ascii")
    out.write_text(json.dumps({"manifest": body, "sequence": sequence, "issued_at": issued_at, "signature": signature}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"Ditulis {out}: urutan {sequence}, {len(body['items'])} item.")
    return 0


def verify(file: Path, public_key: str) -> int:
    try:
        manifest, sequence = catalog_manifest.verify(json.loads(file.read_text(encoding="utf-8")), (public_key,))
        import curated_catalog

        entries = curated_catalog.parse(manifest)
    except Exception as exc:  # noqa: BLE001
        print(f"GAGAL: {exc}", file=sys.stderr)
        return 1
    print(f"OK: urutan {sequence}, {len(entries)} item, tanda tangan sah.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    generate = sub.add_parser("keygen")
    generate.add_argument("--out", type=Path, required=True)
    signer = sub.add_parser("sign")
    signer.add_argument("--manifest", type=Path, required=True)
    signer.add_argument("--key", type=Path, required=True)
    signer.add_argument("--sequence", type=int, required=True)
    signer.add_argument("--out", type=Path, required=True)
    check = sub.add_parser("verify")
    check.add_argument("--file", type=Path, required=True)
    check.add_argument("--public-key", required=True)
    args = parser.parse_args()
    if args.command == "keygen":
        return keygen(args.out)
    if args.command == "sign":
        return sign(args.manifest, args.key, args.sequence, args.out)
    return verify(args.file, args.public_key)


if __name__ == "__main__":
    raise SystemExit(main())
