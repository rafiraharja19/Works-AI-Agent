# Fase 14b: rombakan GUI Works (rilis 1.10.0)
- Status: berjalan, 14b.1 di-merge (PR 199); 14b.T selesai kecuali tiga bukti merah, menunggu tinjauan pemilik
- Diperbarui: 2026-11-02
- Branch / worktree: `fase-14b-t-alat-uji` di `D:/VSCode/Works-AI-Agent-Uji/wt-14b-t`
- Langkah terakhir selesai: 14b.T Ta–Tf: `seed_ui_audit.py`, server MCP palsu, atribut uji K11, `npm run test:ui-sweep`, `ui-sweep-known.json`. Bukti merah ada untuk I9.1, I7.1, I6.2. Belum ada skenario M6.1 (panel Files), S7.1 (daftar tool) dan P3.2 (Catalog); ditambahkan bersama sub-fase yang menutupnya (5c, 13b, 13c) atau saat dibutuhkan.
- Langkah berikutnya: setelah PR 14b.T disetujui, 14b.B1 (backend: kanal asal dan judul) di branch baru dari `origin/main`.
- Menunggu: tinjauan dan persetujuan pemilik atas PR 14b.T.
- Rencana disetujui: [rencana-14b.md](../design/rencana-14b.md) (sumber tunggal; menggantikan checkpoint lama). Kartu keputusan: [decision-card.md](../design/decision-card.md). Activity stream: [agentic-activity-stream.md](../design/agentic-activity-stream.md).
- Bahan: [audit-ui-ux.md](../design/audit-ui-ux.md), [audit-ui-ux-2.md](../design/audit-ui-ux-2.md), [mockup-14b.html](../design/mockup-14b.html), [apple-design.md](../design/apple-design.md), tabel fase di `docs/PLAN.md` baris 14b.
- Aturan khusus alur: Opus merencanakan dan mengaudit, Sonnet mengimplementasi. Jangan mendesain ulang keputusan yang disetujui. Satu sub-fase = satu cabang = satu PR; berhenti untuk tinjauan di tiap sub-fase. Target rilis 1.10.0.

## Catatan
- Crash #185 (Explain di lebar 1488–1712 px) tidak di-hotfix; ditutup di 14b.5 (irisan 5a).
- Migrasi berikutnya 0063; rilis terakhir 1.9.8 (3fb85df). Nomor migrasi diambil saat dikerjakan.
