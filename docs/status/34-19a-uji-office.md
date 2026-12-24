# 34.19a uji pustaka Office
- Status: ditahan
- Diperbarui: 2026-12-25 (worker Orca task_1ac57b887ff2, Sonnet 5.6)
- Branch / worktree: docs-34-19a-hasil (dokumen) dan uji-34-19a-office (harness) di D:\Works-AI-Agent\uji-34-19a-office
- Langkah terakhir selesai: uji `@extend-ai/react-xlsx` 0.27.0 (laporan §10) dan "Keputusan untuk pemilik"
- Langkah berikutnya: pemilik memutuskan 34.19e; lalu jadwalkan 34.19b
- Menunggu: pemilik (usul: 34.19e dibatasi ke CSV, edit Excel ditunda)
- Rencana disetujui: docs/design/rencana-office-asli-edit.md
- Bahan: docs/design/uji-pustaka-office-34-19a.md
- Aturan khusus alur: branch uji-34-19a-office tidak pernah di-merge

## Catatan
- Harness: branch `uji-34-19a-office`, commit `44040f08`, folder `uji/office-34-19a/` (cara jalan di `README.md` folder itu).
- Folder sementara di luar repo, jangan dihapus dulu: `D:\Works-AI-Agent\_tmp-uji-office-34-19a\` (tarball, `node_modules`, contoh, ekspor Office, hasil `out/*.jsonl`, screenshot).
- Jebakan: jangan `await app.whenReady()` di tingkat atas main ESM (deadlock). `npm pkg set` dengan nama paket bertitik merusak `package.json`.
