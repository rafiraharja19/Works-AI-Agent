# 14b-L L5.7 — Buka berkas dari kartu Output

Branch `fase-14b-l5-7-buka-berkas`. Keputusan: [keputusan-3c/l5-7.md](../../keputusan-3c/l5-7.md).

## Diubah
- `apps/desktop/src/path-ipc.mjs`: `openFileInRoots` (daftar putih jenis, realpath di dalam root) + `OPENABLE_EXTENSIONS`.
- `apps/desktop/src/main.mjs` + `preload.cjs`: IPC `desktop:open-file(path, conversationId)`; root diambil dari backend di proses utama.
- UI: `api.ts` (`openFile`), `chat-file-result.tsx` (tombol Open, toast galat), `i18n.tsx`.

## Uji
- `node --test test/open-path.test.mjs` (2: dalam root OK; luar root, exe/ps1, relatif, tak ada, traversal, root tak sah, symlink ditolak) + `units.test.mjs` tetap lulus.
- vitest `chat-file-result.test.tsx` 4, design-tokens + motion 123; tsc bersih; lint 0 galat.
- Electron terang+gelap 1280 `apps/desktop/test/l5-7-buka-berkas-interaksi.mjs` 10/10: kartu Open+Preview, toast galat untuk .py, IPC menolak berkas di luar root, relatif/traversal/UNC. Jalur sukses (membuka aplikasi bawaan) hanya diuji unit agar tes tidak meluncurkan aplikasi.
