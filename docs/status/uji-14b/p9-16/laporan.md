# 14b 9.16 — Nomor baris untuk semua blok kode

Keputusan pemilik 2026-11-12: saklar Show line numbers berlaku untuk semua blok kode.

- Kode: `LINE_NUMBER_MIN_LINES` dihapus; `canLineNumbers` kini `meta.kind === "code" && meta.highlight` (`apps/ui/src/lib/code-block-meta.ts`). Blok non-kode dan tanpa sorotan tetap tanpa nomor. Tes `scripts/test-code-block-meta.mjs` disesuaikan.
- Mockup `docs/design/mockup-14b.html`: tidak berubah. Tidak ada blok kode chat tanpa gutter di sana (panel kode `.cpn` sudah bernomor; kelas `.cb` bukan blok kode). Deskripsi saklar di Appearance tidak berubah.

## Hasil
- `npm run typecheck`: bersih. `npm run lint`: 0 galat (32 peringatan lama). `npx vitest run`: 176 berkas, 1309 tes lulus. `node scripts/test-code-block-meta.mjs`: OK.
- Electron 44 nyata, `WORKS_DATA_DIR` sementara (`uji.mjs`, `seed_blok.py`, `hasil.json`): **9 dari 9 hijau**. Blok 1, 6, 14 baris x terang/gelap x 1280/1712 (viewport 1280x900 dan 1712x900 lewat CDP) x saklar nyala (nomor = jumlah baris) / mati (0 nomor). 8 foto `<lebar>-<tema>-<nyala|mati>.png`.
- Catatan: foto membandingkan dengan perilaku mockup (panel kode bernomor); tidak ada mockup blok chat untuk disandingkan.
- Tanpa menyentuh DB nyata.
