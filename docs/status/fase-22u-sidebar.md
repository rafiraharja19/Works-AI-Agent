# Fase 22U U-sidebar: chip filter kanal (K-05)
- Status: menunggu pemilik
- Diperbarui: 2026-11-19 (sesi u-sidebar, Sonnet)
- Branch / worktree: fase-22u-sidebar di .claude/worktrees/fase-22u-sidebar-5a9669
- Langkah terakhir selesai: kode + vitest (19/19), eslint dan tsc bersih; PR dibuka
- Langkah berikutnya: pemilik memutuskan uji Electron (lihat catatan) lalu merge
- Menunggu: pemilik
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris U-sidebar)

## Catatan
- Perubahan: `sidebar-recents.tsx`. Chip "Filter by channel" kini tampil hanya bila ada lebih dari satu kanal yang punya chip (`filterOptions.length > 2`). Sebelumnya `channels.length > 1`: kanal Automations (scheduler/webhook) tidak punya chip, jadi Desktop + Automations menampilkan chip "All | Desktop" yang tidak berguna. Judul kanal tetap tampil bila ada >1 kanal.
- Tes: `sidebar-recents.test.tsx` (satu kanal sudah ada; baru: Desktop + Automations tanpa chip, judul tetap).
- Uji Electron terang/gelap BELUM dijalankan: worktree ini tidak punya `services/agent/.venv` dan `apps/desktop/node_modules`, dan aturan melarang unduh paket. Perubahan murni render klien (satu kondisi).
