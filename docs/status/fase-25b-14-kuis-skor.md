# Fase 25b.14 Kuis skor
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi fase-25b-14-kuis-skor, Sonnet)
- Branch / worktree: fase-25b-14-kuis-skor di D:/Works-AI-Agent/fase-25b-14-kuis-skor
- Langkah terakhir selesai: baris skor kuis mengikuti mockup; vitest (kuis + 3 tes penjaga, 158 lulus), tsc, eslint, build UI, uji Electron 25 cek lulus (light/dark, 1280/720)
- Langkah berikutnya: CI `ci-ok` hijau di PR, lalu merge oleh main chat
- Menunggu: main chat (merge); pemilik (dua selisih teks di Catatan)
- Rencana disetujui: docs/design/rencana-fase-25-34.md (lanjutan 25b.4)
- Bahan: docs/status/komparasi/bukti/fase-25b-14/ (PNG app dan `mockup-*.png`, `hasil-25b-14.json`)
- Aturan khusus alur: hanya `chat-artifact-quiz.tsx`, tesnya, dan berkas status

## Catatan
- Tiap baris skor menampilkan jawaban benar; baris salah diberi awalan "Correct: ". "Your answer: …" dihapus (perubahan teks UI diizinkan pemilik). Jarak 2 px antara judul dan jawaban dihapus (mockup tanpa jarak).
- Uji Electron: `node apps/desktop/test/25b-4-kuis-interaksi.mjs docs/status/komparasi/bukti/fase-25b-14` (butuh `npm run build -w @works/ui`). Skrip ditambah kuis keempat berisi soal/jawaban mockup, perbandingan teks dan metrik baris jawaban, dan kini menulis `hasil-25b-14.json` ke folder fase-25b-14 secara bawaan.
- Selisih ukuran yang tersisa (info di JSON): primitif `Button` dan line-height token (keputusan pemilik "keep app").
- Selisih lain di layar skor yang TIDAK diubah (di luar teks yang diizinkan), butuh keputusan pemilik: (1) skor "3 / 4" vs mockup "3 of 4"; (2) judul baris app diawali nomor "1.", mockup tanpa nomor; (3) mockup memotong judul panjang satu baris (ellipsis), app membungkus; (4) daftar app berbingkai di dalam padding, mockup baris bergaris selebar kartu.
