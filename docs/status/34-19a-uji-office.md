# 34.19a uji pustaka Office
- Status: ditahan
- Diperbarui: 2026-12-25 05:45 WIB (worker Orca task_c4b262aacd8d, Sonnet 5.6)
- Branch / worktree: docs-34-19a-hasil (dokumen) dan uji-34-19a-office (harness) di D:\Works-AI-Agent\uji-34-19a-office
- Langkah terakhir selesai: uji `@docx-editor.dev` 2.46.0, rekomendasi "pakai dengan syarat" (laporan §9)
- Langkah berikutnya: sesi baru menguji `@extend-ai/react-xlsx` 0.27.0
- Menunggu: main chat (keputusan atas syarat §9.7 dan penjadwalan uji react-xlsx)
- Rencana disetujui: docs/design/rencana-office-asli-edit.md
- Bahan: docs/design/uji-pustaka-office-34-19a.md
- Aturan khusus alur: branch uji-34-19a-office tidak pernah di-merge

## Catatan
- Harness: branch `uji-34-19a-office`, commit `f826d21e`, folder `uji/office-34-19a/` (cara jalan di `README.md` folder itu).
- Folder sementara di luar repo, jangan dihapus dulu: `D:\Works-AI-Agent\_tmp-uji-office-34-19a\` (tarball, `node_modules`, contoh, ekspor Office, hasil `out/*.jsonl`, screenshot).
- `app/src/xlsx.jsx` sudah ada dan bisa dibangun, belum pernah dijalankan.
- Sisa untuk react-xlsx: kemiripan, CSP, jaringan, ukuran, memori dan beku, berkas rusak dan bom, simpan ulang (tanpa suntingan dan satu suntingan, banding bagian XML dan `.rels`), tema gelap.
- Jebakan: jangan `await app.whenReady()` di tingkat atas main ESM (deadlock). `npm pkg set` dengan nama paket bertitik merusak `package.json`.
