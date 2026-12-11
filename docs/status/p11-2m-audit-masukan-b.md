# 11.2m Audit masukan demo ulang (gelombang B)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-14 (sesi p11-2m, Sonnet)
- Branch / worktree: fase-14b-p11-2m-audit-masukan-b di .claude/worktrees/fase-14b-p11-2m-audit-masukan-b-1fd9b1
- Langkah terakhir selesai: audit 7 butir + laporan + PNG Electron terang/gelap (PR laporan terbuka)
- Langkah berikutnya: main chat memecah 11.2n–11.2t dari laporan; pemilik menjawab Q1, Q3, Q4a, Q4b, Q5, Q6, Q7
- Menunggu: keputusan pemilik (daftar Q di laporan)
- Rencana disetujui: docs/design/rencana-p11-2-perbaikan.md
- Bahan: docs/status/uji-14b/p11-2m/laporan.md, docs/design/foto-11-2-pemilik-b/masukan.md
- Aturan khusus alur: audit saja; kode, mockup, seed, gerbang tidak diubah

## Catatan
Akar menonjol: terminal mati sendiri ±2 detik karena `stdio: "ignore"` (stdin NUL) di `path-ipc.mjs:60` dan tes 11.2i tidak memeriksa umur proses; tombol jendela adalah `titleBarOverlay` OS yang tidak bisa diredupkan backdrop web; kartu Sources hanya membaca hasil `web_search` (Tavily).
