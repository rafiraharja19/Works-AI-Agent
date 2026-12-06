# 14b 8.2a Nav Settings (5C)

- Status: selesai (sebelumnya: menunggu pemilik (PR dibuka, tidak di-merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-10 (sesi p8-2a-nav-settings, claude-haiku-5-5)
- Branch / worktree: fase-14b-p8-2a-nav-settings di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-p8-2a-nav-settings-5a9153
- Langkah terakhir selesai: nav sesuai keputusan pemilik; tes pane, typecheck, lint, Electron 84/84 (1280/1712/1024/760, terang+gelap)
- Langkah berikutnya: review dan merge oleh pemilik; lanjut 8.2b setelah merge
- Menunggu: keputusan pemilik (merge PR)
- Rencana disetujui: brief di `origin/fase-14b-g5a-catatan:docs/status/penugasan/p8-2a-nav-settings.md`; keputusan Plugins/Desktop dari main chat (2026-11-10)
- Bahan: `docs/status/uji-14b/p8-2a/` (screenshot Electron); `docs/design/mockup-14b-spec/settings.md`
- Aturan khusus alur: tidak merge; maks 1 Electron

## Catatan

- Keputusan main chat: Plugins & skills → item "Connectors" (id `plugins`); Desktop → item grup Devices (hanya desktop), setelah Data & backups, sebelum Diagnostics; Developer tetap tampil (disembunyikan di 8.2f); Notifications dan Automations tidak dibuat (P9, 8.2e).
- Alias: `section=plugins`, `section=external-agents`, `section=keys`→`models` tetap jalan (id tidak berubah).
- `docs/design/apple-design.md` §3.1: urutan tabel diselaraskan dengan mockup (Personal sebelum Models; Developer terakhir). Dicatat di §11.
- Beda tersisa: Notifications dan Automations belum ada pane; Developer selalu tampil sampai 8.2f; label Works "Usage & budget", "Data & backups", "Coding agents" mengikuti mockup.
- Uji: `settings-panes.test.tsx` 13/13; typecheck dan lint bersih; `apps/desktop/test/p8-1-settings-modal-interaksi.mjs` 84/84 (`P81_TAG=8.2a`).
- Suite penuh `apps/ui`: 1092/1093; satu gagal di `legacy-scripts.test.ts` (`test-prism-language-map.mjs`: "modul Prism hilang untuk javascript"). Berkas itu tidak disentuh sesi ini; belum diverifikasi di main.
- `apps/ui/src/lib/i18n.tsx` berubah hanya karena merge `origin/main` (7 commit); tidak diubah sesi ini.
