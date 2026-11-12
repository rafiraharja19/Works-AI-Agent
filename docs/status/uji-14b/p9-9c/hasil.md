# 14b 9.9c: hasil uji

- `npm run typecheck`: bersih. `npm run lint`: 0 error (32 peringatan lama). `npx vitest run`: 173 berkas, 1284 tes lulus (termasuk `raw-pre.test.tsx`). `scripts/test-code-block-meta.mjs`: OK.
- Sapuan Electron `apps/desktop/test/p9-9c-kode-sebaris-interaksi.mjs` (WORKS_DATA_DIR sementara, seed `seed_p9_9c.py`): 24/24 lulus, terang + gelap × 1280/1712. Screenshot chat dan Settings > Coding agents di folder ini.
- Bundel (`vite build`): index 382,39 KB gzip, chat 403,66 KB gzip, chunk `code-view` (Shiki) 61,85 KB gzip (≤ 70). Sebelum: index 382,40 / chat 403,74 KB gzip. Prism sudah tidak di-import sejak 9.9b, jadi selisih kecil (dist 15893 → 15889 KB); yang hilang terutama dependensi dari package-lock.
- Keputusan pemilik 2026-11-12: Opsi 3. Chip kode sebaris = latar `--surface-1` (token `surface`; #f2f2f7 terang, #2c2c2e gelap), radius 4px, padding 2px 4px, warna teks dari tema kode. Menyimpang dari mockup, jadi `docs/design/mockup-14b.html` diperbarui (aturan `code` sebaris; `.row code`, `.meta code`, `pre code`, `.cvar .cap code` dikecualikan). Perbandingan: `banding-kode-sebaris-*.png`.
- Vitest 174 berkas / 1285 tes lulus (tambah `inline-code.test.tsx`); sapuan Electron diulang 24/24, screenshot diganti.
