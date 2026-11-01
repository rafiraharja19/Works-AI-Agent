# Fase 14b: rombakan GUI Works (rilis 1.10.0)
- Status: berjalan, 14b.1 (dokumen) selesai, menunggu tinjauan pemilik
- Diperbarui: 2026-11-02
- Branch / worktree: `fase-14b-1-rencana` di `D:/VSCode/Works-AI-Agent-Uji/wt-14b-1` (PR ke `main`; jangan merge sebelum pemilik menyetujui)
- Langkah terakhir selesai: 14b.1a–1e (rencana + audit disalin ke repo, `docs/PLAN.md` §7.7, K1–K12 di `apple-design.md`, `mockup-14b.html` 12 mockup terang/gelap, berkas status). Tidak ada kode aplikasi yang berubah.
- Langkah berikutnya: setelah pemilik menyetujui PR 14b.1 dan berkata lanjut, mulai 14b.T (alat uji UI) di branch baru dari `origin/main`; urutan lengkap di `docs/PLAN.md` §7.7.
- Menunggu: tinjauan dan persetujuan pemilik atas PR 14b.1 (titik henti wajib).
- Rencana disetujui: [rencana-14b.md](../design/rencana-14b.md) (sumber tunggal; menggantikan checkpoint lama). Kartu keputusan: [decision-card.md](../design/decision-card.md). Activity stream: [agentic-activity-stream.md](../design/agentic-activity-stream.md).
- Bahan: [audit-ui-ux.md](../design/audit-ui-ux.md), [audit-ui-ux-2.md](../design/audit-ui-ux-2.md), [mockup-14b.html](../design/mockup-14b.html), [apple-design.md](../design/apple-design.md), tabel fase di `docs/PLAN.md` baris 14b.
- Aturan khusus alur: Opus merencanakan dan mengaudit, Sonnet mengimplementasi. Jangan mendesain ulang keputusan yang disetujui. Satu sub-fase = satu cabang = satu PR; berhenti untuk tinjauan di tiap sub-fase. Target rilis 1.10.0.

## Catatan
- Crash #185 (Explain di lebar 1488–1712 px) tidak di-hotfix; ditutup di 14b.5 (irisan 5a).
- Migrasi berikutnya 0063; rilis terakhir 1.9.8 (3fb85df). Nomor migrasi diambil saat dikerjakan.
