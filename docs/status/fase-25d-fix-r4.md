# Status: Fase 25d perbaikan R-4 (warna hex di luar token)

- Status: selesai (sebelumnya: menunggu CI `ci-ok` (PR #811 dibuka; merge menunggu koordinator/pemilik); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-01 (worker Orca Antigravity)
- Branch / worktree: `fix-25d-r4` di `D:\Works-AI-Agent\fix-25d-r4`
- Rujukan: `docs/status/audit-fase-25d.md` (temuan R-4), `docs/design/works-design.md` §13 & Lampiran A §11.
- Disetujui pemilik: 2026-12-01 (item 48).

## Perubahan
1. `apps/ui/src/styles.css`: menambahkan 6 token semantik sorotan blok kode pada ketiga tema (`dark`, `light`, `tasku-light`) dengan nilai yang menjaga tampilan semula persis: `--code-match-bg`, `--code-match-active-bg`, `--code-match-active-fg`, `--code-match-active-ring`, `--code-line-highlight-bg`, `--code-line-highlight-bar`.
2. `apps/ui/src/components/chat-code-block.tsx`: mengganti seluruh warna hex/rgba di `MATCH_STYLE`, `ACTIVE_MATCH_STYLE`, dan `LINE_HIGHLIGHT_STYLE` ke token `var(--code-*)`.
3. `apps/ui/src/components/chat-office-preview.tsx`: mengganti hex cadangan (`#fff`/`#111`/`#ffffff`/`#111111`/`#d4d4d4`) pada `documentThemeCss()` ke warna sistem CSS standar (`Canvas`, `CanvasText`, `GrayText`); pada kondisi nyata ketiga tema tetap memakai nilai token `--bg`, `--fg`, `--border`.
4. `apps/ui/eslint.config.js` & `apps/ui/src/design-tokens.test.ts`: mencabut `chat-code-block.tsx` dan `chat-office-preview.tsx` dari daftar pengecualian `COLOR_LITERAL_FILES` dan mendaftarkan 6 token `--code-*` ke `REQUIRED`.
5. Tidak menyentuh berkas yang dikecualikan/diterima (`provider-logo.tsx`, `google-drive-icon.tsx`, `select.tsx`) maupun irisan lain.

## Pengujian
- `npm run typecheck -w @works/ui`: lulus (0 galat).
- `npm run lint -w @works/ui`: lulus (0 error).
- Vitest (`--maxWorkers=2`):
  - `src/design-tokens.test.ts` (125 tes), `src/components/chat-code-block.test.tsx` (2 tes), `src/components/chat-file-preview-panel.test.tsx` (7 tes): 134/134 lulus.
  - Folder `src/components`, `src/lib`, `src/routes`: seluruhnya lulus.
- Electron nyata (1 sesi, 1280×800, 3 tema `light` / `dark` / `tasku-light`, `WORKS_DATA_DIR` terisolasi): 23/23 cek lulus, 0 galat konsol.
  - Bukti tangkapan layar di `docs/status/komparasi/bukti/fase-25d-fix-r4/`:
    - `code-highlight-light.png`, `code-highlight-dark.png`, `code-highlight-tasku-light.png`
    - `office-preview-light.png`, `office-preview-dark.png`, `office-preview-tasku-light.png`
    - `hasil.json`

## Checklist works-design §13
1. Hanya satu primary di permukaan ini? Ya (tidak menambah tombol).
2. Baris ≤ 2 tombol? Ya (tidak mengubah tombol).
3. Semua warna dari token §2, tidak ada hex lepas? Ya (0 hex di kedua berkas, dikunci ESLint).
4. Ukuran huruf hanya dari skala §3? Ya.
5. Radius dan garis dari §4? Ya.
6. Bayangan hanya pada benda melayang? Ya.
7. Keadaan kosong, memuat, gagal, nonaktif ada? Ya (tidak berubah).
8. Gelap dan 720 px benar? Ya (diuji 3 tema, tanpa perubahan tata letak).
9. Keyboard dan pembaca layar menjangkau semuanya? Ya.
10. Teks mengikuti §10? Ya.
11. Komponen bersama dipakai (bukan `<button>` mentah)? Ya.
