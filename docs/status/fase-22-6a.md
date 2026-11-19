# 22.6-a Cek advisori paket OSV (M-38) 🔒
- Status: berjalan
- Diperbarui: 2026-11-19 (sesi fase-22-6a-osv, Sonnet)
- Branch / worktree: claude/fase-22-6a-osv-1db24c di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22-6a-osv-1db24c
- Langkah terakhir selesai: osv_check.py + tes (13), gerbang di approve admin dan catalog_import, UI kartu izin + vitest (settings 295 lulus)
- Langkah berikutnya: audit securitymaxxing:deps + diff (docs/design/audit-22-6a.md), uji Electron empat keadaan terang/gelap, PR
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (22.6-a)
- Bahan: docs/design/mockup-fase-22.html (view Chat, kasus osv)
- Aturan khusus alur: aturan bersama G1

## Catatan
- Cache hasil di memori (TTL 6 jam), bukan tabel: tanpa migrasi.
- `url_fetch.py` tidak diubah (pembaca terbatas ada di osv_check sendiri); berkas di luar daftar yang disentuh: `routers/admin.py`, `mcp_secrets.py`, `catalog_import.py`, `lib/settings-api.ts`, `lib/describe-error.ts`, `access-section.tsx` (titik persetujuan sebenarnya).
- Teks "Not checked" di UI tanpa "was scanned on this computer" (tidak selalu benar).
