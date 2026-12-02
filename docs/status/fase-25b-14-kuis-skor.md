# Fase 25b.14 Kuis skor
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi fase-25b-14-kuis-skor, Sonnet)
- Branch / worktree: fase-25b-14-kuis-skor di D:/Works-AI-Agent/fase-25b-14-kuis-skor
- Langkah terakhir selesai: layar skor kuis mengikuti mockup (termasuk 4 keputusan pemilik); vitest (kuis + 3 tes penjaga, 158 lulus), eslint, build UI, uji Electron 29 cek lulus (light/dark, 1280/720)
- CI PR #835: `ci-ok` hijau di 22395598 (sebelum 4 keputusan pemilik); hasil untuk commit berisi berkas ini belum ada saat ditulis, baca di PR
- Langkah berikutnya: pastikan `ci-ok` hijau di head PR #835, lalu merge oleh main chat
- Menunggu: main chat (merge)
- Rencana disetujui: docs/design/rencana-fase-25-34.md (lanjutan 25b.4)
- Bahan: docs/status/komparasi/bukti/fase-25b-14/ (PNG app dan `mockup-*.png`, `hasil-25b-14.json`)
- Aturan khusus alur: hanya `chat-artifact-quiz.tsx`, tesnya, dan berkas status

## Catatan
- Tiap baris skor menampilkan jawaban benar; baris salah diberi awalan "Correct: ". "Your answer: …" dihapus (perubahan teks UI diizinkan pemilik).
- Keputusan pemilik 2026-12-02 (diteruskan main chat), keempatnya "ikuti mockup": (1) skor "3 of 4"; (2) judul baris tanpa nomor "1."; (3) judul panjang satu baris dengan ellipsis, teks penuh di atribut `title` dan isi elemen; (4) daftar tanpa bingkai: bagian skor, baris, dan kaki selebar kartu dengan garis rambut. Di panel pratinjau (tanpa badan kartu) margin negatif tidak berlaku.
- Uji Electron: `node apps/desktop/test/25b-4-kuis-interaksi.mjs docs/status/komparasi/bukti/fase-25b-14` (butuh `npm run build -w @works/ui`). Skrip memuat kuis keempat berisi soal/jawaban mockup; membandingkan teks skor/judul/jawaban, metrik bagian skor, baris dan kaki, jarak baris ke tepi kartu, serta memeriksa ellipsis judul panjang.
- Selisih ukuran yang tersisa (info di JSON): primitif `Button` (termasuk tinggi minimum 40 px di lebar <768) dan line-height token (keputusan pemilik "keep app").
