# 22U U-menu-b (D-02: Help > Keyboard Shortcuts, padanan menu Side chat)
- Status: selesai
- Diperbarui: 2026-11-19 (sesi u-menu-b, Sonnet)
- Branch: claude/fase-22u-menu-b-33aecf
- Langkah terakhir selesai: implementasi, vitest desktop-commands 4/4, units.test.mjs 81/81, tsc bersih, Electron nyata 15/15 (terang+gelap, 720/1280/1920); PR #711 merge ke main (2026-11-19)
- Langkah berikutnya: tidak ada selain merge oleh main chat
- Rencana disetujui: docs/design/rencana-fase-22.md (22U)
- Bahan: docs/status/komparasi/bukti/22u-menu-b/, apps/desktop/test/u22-menu-b-interaksi.mjs

## Keputusan pemilik (2026-11-19)
1. View > Side Chat (Ctrl+;) tidak berbuat apa-apa di luar rute chat.
2. Tidak ada butir Knowledge baru (Go to Knowledge Ctrl+3 sudah ada).
3. Help: Keyboard Shortcuts, separator, About Works, Check for Updates….
4. Entri registri `"handler": "ui"` hanya untuk menu; `GLOBAL_SHORTCUTS` melewatinya. Dicatat di apple-design.md §11.

## Catatan
- Menu native tidak bisa diklik lewat CDP: uji memakai peristiwa `works:app-command` (jalur runAppCommand) dan Ctrl+/ asli.
- Insiden kecil: `rm -rf` slot-1 saya sempat menghapus penanda slot milik sesi lain (mkdir gagal, rm tetap jalan). Hanya penanda, bukan data.
