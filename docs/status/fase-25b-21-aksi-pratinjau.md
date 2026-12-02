# Fase 25b.21: Kartu aksi + pratinjau kode (irisan P8 audit 25b.13)
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree, Sonnet 5.5)
- Branch / worktree: `fase-25b-21-aksi-pratinjau` di `D:/Works-AI-Agent/fase-25b-21-aksi-pratinjau`
- Langkah terakhir selesai: membaca laporan audit (`origin/fase-25b-13-audit:docs/status/fase-25b-13-audit.md`), kode, dan mockup; belum ada kode yang diubah.
- Langkah berikutnya: setelah arti tombol "Open" dijawab, kerjakan P-6, P-7, P-9, lalu vitest, penjaga, Electron 25b-8 dan 25b-12 (terang+gelap, 720/1280), bukti di `docs/status/komparasi/bukti/fase-25b-21/`, PR.
- Menunggu: jawaban arti tombol "Open" (P-9). Opsi: (a, rekomendasi) tampilan besar di dalam app memakai iframe sandbox + CSP yang sama; (b) jendela Electron terpisah yang ter-sandbox tanpa jaringan; (c) berkas sementara di browser sistem.
- Rencana disetujui: `docs/design/rencana-fase-25-34.md` baris 25b.13; jawaban pemilik P-6, P-7, P-9 di laporan audit.
- Aturan khusus alur: pratinjau tetap sandbox tanpa `allow-same-origin` dan tanpa jaringan; berhenti di PR; jangan rilis.
