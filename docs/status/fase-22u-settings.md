# 22U U-settings (kerangka Settings)
- Status: berjalan
- Diperbarui: 2026-11-19 (sesi worktree, Sonnet)
- Branch / worktree: claude/fase-22u-settings-9b134b di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-settings-9b134b
- Langkah terakhir selesai: kode + vitest (pane-nav, settings-panes) lulus; tsc dan eslint bersih
- Langkah berikutnya: build UI, uji Electron 720/1280/1920 terang+gelap (`apps/desktop/test/u-settings-manual-interaksi.mjs`, USET_OUT=docs/status/komparasi/bukti/22u-settings), catat §11, PR
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris U-settings)

## Catatan
- Gulir otomatis daftar pane lewat `revealInScroller`; kalimat penjelas `blurb` per pane di header; lencana New lewat `newIn`/`isNewIn` (Notifications = 1.10, kini hilang di 1.11); rute remote menampilkan catatan + Back.
- Header jadi lebih tinggi dari 52 px bila kalimat membungkus: mockup diam, mohon tinjau pemilik.
