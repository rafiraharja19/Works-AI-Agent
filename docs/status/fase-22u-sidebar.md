# Fase 22U U-sidebar: chip filter kanal (K-05)
- Status: selesai
- Diperbarui: 2026-11-19 (sesi u-sidebar, Sonnet)
- Branch / worktree: fase-22u-sidebar di .claude/worktrees/fase-22u-sidebar-5a9669
- Langkah terakhir selesai: kode + vitest (19/19), eslint, tsc; uji Electron terang+gelap 720/1280/1920, satu dan dua kanal: 0 gagal (PR 687); PR #687 merge ke main (2026-11-18)
- Langkah berikutnya: ci-ok hijau, lalu merge dengan izin pemilik
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris U-sidebar)

## Catatan
- Perubahan: `sidebar-recents.tsx`. Chip "Filter by channel" kini tampil hanya bila ada lebih dari satu kanal yang punya chip (`filterOptions.length > 2`). Sebelumnya `channels.length > 1`: kanal Automations (scheduler/webhook) tidak punya chip, jadi Desktop + Automations menampilkan chip "All | Desktop" yang tidak berguna. Judul kanal tetap tampil bila ada >1 kanal.
- Tes: `sidebar-recents.test.tsx` (satu kanal sudah ada; baru: Desktop + Automations tanpa chip, judul tetap).
- Uji Electron (2026-11-19, `apps/desktop/test/u-sidebar-chip.mjs satu|dua`, data seed sementara, klik mouse CDP): satu kanal (seed_p9_9a) chip tidak tampil dan tanpa judul kanal; dua+ kanal (seed_ui_audit --demo: Desktop, WhatsApp, Telegram) chip All/Desktop/WhatsApp/Telegram tampil; klik "Desktop" memilihnya dan menyaring. Sama sebelum dan sesudah muat ulang, terang dan gelap, 720/1280/1920: 0 gagal. Bukti: `docs/status/komparasi/bukti/22u-sidebar/`.
