# 14b 6.6 Kartu Subagen di rail
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-09 (sesi p6-6-subagen, Sonnet)
- Branch / worktree: claude/fase-14b-p6-6-subagen-5845fb di `.claude/worktrees/fase-14b-p6-6-subagen-5845fb`
- Langkah terakhir selesai: kartu `subagents-card.tsx` terpasang di rail, tes vitest 7/7, Electron 36/36 (terang+gelap, 1280/1712)
- Langkah berikutnya: PR ke main (CI, izin pemilik untuk merge); 6.2 baris Git menyusul
- Menunggu: pemilik (merge)
- Rencana disetujui: [docs/design/rencana-perbaikan-pasca-audit-14b.md](../design/rencana-perbaikan-pasca-audit-14b.md) §6.6
- Bahan: screenshot `docs/status/uji-14b/p6-6/`, skrip `apps/desktop/test/p6-6-subagen-interaksi.mjs`
- Aturan khusus alur: jangan merge; jangan ubah `perbaikan-pasca-audit-14b.md`

## Catatan
- Data cukup, tanpa perubahan backend: `GET /api/subagents/runs` (polling; delegasi memblokir giliran, SSE `subagent_activity` baru terbit setelah selesai), `GET /api/subagents/runs/{id}/events` (langkah, migrasi 0067), `POST .../stop`. Progres = jumlah langkah distinct dari `max_steps` profil; ikon/warna avatar dari `icon`/`tint` profil.
- Tidak ada di data: keadaan "Waiting for researcher" (mockup); tidak dibuat.
