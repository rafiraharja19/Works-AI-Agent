# 14b 10.8 Katalog bertanda (PR 127)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-12 (sesi p10-8, Sonnet)
- Branch / worktree: katalog-manifes-bertanda (PR 127), dikerjakan dari claude/fase-14b-p10-8-katalog-bertanda-0130df
- Langkah terakhir selesai: origin/main digabung; kunci Ed25519 dibuat atas izin pemilik; kunci publik dipasang di `PUBLIC_KEYS_B64`; verifikasi lulus untuk manifes bertanda dan gagal untuk yang diubah.
- Langkah berikutnya: pemilik menyetujui dan merge PR 127; rilis; lalu unggah manifes bertanda pertama ke sumber pembaruan.
- Menunggu: pemilik (merge, rilis, unggah manifes)

## Kunci
- Kunci pribadi (path saja): `%USERPROFILE%\.works-signing\catalog-ed25519.key` (di luar repo; cadangkan sendiri; tidak boleh dibagikan atau di-commit).
- Kunci publik: `UZ169hwqIO8iGeD0BtBZDL5CGrRNYf9ld/Ja6iW4cqo=`
- Sidik jari (SHA-256 byte kunci publik): `29c024646bc2a0c78d6e8e47f07806a22d2d2f46df54cf9a8c8dd130191a6243`
- Dibuat atas izin pemilik khusus 10.8 (pengecualian aturan "kunci pribadi tidak disentuh agent"); agent tidak mencetak atau menyimpan kunci pribadi di tempat lain.

## Menandatangani ulang (tiap perubahan daftar)
Dari `services/agent`, dengan sequence lebih besar dari sebelumnya dan lebih besar dari `sequence` di `catalog/curated.json`:
```
python scripts/manual/sign_manifest.py sign --manifest catalog/curated.json --key %USERPROFILE%\.works-signing\catalog-ed25519.key --sequence N --out manifest.json
python scripts/manual/sign_manifest.py verify --file manifest.json --public-key UZ169hwqIO8iGeD0BtBZDL5CGrRNYf9ld/Ja6iW4cqo=
```
Unggah `manifest.json` ke `<WORKS_UPDATE_FEED>/catalog/manifest.json`. Rotasi kunci: buat kunci baru, tambahkan sebagai slot kedua `PUBLIC_KEYS_B64`, rilis, lalu pakai kunci baru dan hapus yang lama di rilis berikutnya.
