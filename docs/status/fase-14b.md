# Fase 14b: rombakan GUI Works (rilis 1.10.0)
- Status: berjalan, 14b.1 (PR 199) dan 14b.T (PR 200) di-merge; 14b.B1 selesai, PR dibuka, menunggu tinjauan pemilik
- Diperbarui: 2026-11-02
- Branch / worktree: `fase-14b-b1-kanal-judul` di `D:/VSCode/Works-AI-Agent-Uji/wt-14b-b1`
- Langkah terakhir selesai: 14b.B1 (backend kanal asal dan judul): migrasi 0063 `conversations.origin_channel` dengan isi ulang, pengisian dari kanal run, `GET /api/conversations?channel=`, baris kosong disembunyikan (B1e), judul lewat peran `light` dengan judul cadangan (B1d). Suite backend 4699 tes hijau setelah menyesuaikan 4 tes (hash kontrak OpenAPI, daftar tanpa pesan, tes judul gagal).
- Langkah berikutnya: setelah PR 14b.B1 disetujui, 14b.B2 (backend: kontrak kartu dan teks) di branch baru dari `origin/main`.
- Menunggu: tinjauan dan persetujuan pemilik atas PR 14b.B1.
- Rencana disetujui: [rencana-14b.md](../design/rencana-14b.md) (sumber tunggal; menggantikan checkpoint lama). Kartu keputusan: [decision-card.md](../design/decision-card.md). Activity stream: [agentic-activity-stream.md](../design/agentic-activity-stream.md).
- Bahan: [audit-ui-ux.md](../design/audit-ui-ux.md), [audit-ui-ux-2.md](../design/audit-ui-ux-2.md), [mockup-14b.html](../design/mockup-14b.html), [apple-design.md](../design/apple-design.md), tabel fase di `docs/PLAN.md` baris 14b.
- Aturan khusus alur: Opus merencanakan dan mengaudit, Sonnet mengimplementasi. Jangan mendesain ulang keputusan yang disetujui. Satu sub-fase = satu cabang = satu PR; berhenti untuk tinjauan di tiap sub-fase. Target rilis 1.10.0.

## Catatan
- Migrasi berikutnya 0064 (0063 dipakai B1a).
- Crash #185 (Explain di lebar 1488–1712 px) tidak di-hotfix; ditutup di 14b.5 (irisan 5a).
- Rilis terakhir 1.9.8 (3fb85df). Nomor migrasi diambil saat dikerjakan.
