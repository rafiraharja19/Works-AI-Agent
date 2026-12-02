# Fase 25b.4 Kuis
- Status: berjalan
- Diperbarui: 2026-12-02 (sesi fase-25b-4-kuis, Sonnet)
- Branch / worktree: fase-25b-4-kuis di D:/Works-AI-Agent/fase-25b-4-kuis
- Langkah terakhir selesai: kode `chat-artifact-quiz.tsx` + tes; typecheck, eslint, vitest hijau; uji Electron nyata 25 cek lulus (light/dark, 1280/720) termasuk kecocokan piksel dengan mockup tab 13
- Langkah berikutnya: CI `ci-ok` hijau, lalu merge oleh main chat setelah 25b.0
- Menunggu: main chat (merge)
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.4)
- Aturan khusus alur: hanya `chat-artifact-quiz.tsx` (+ tes); padding isi milik `frame()`

## Catatan
- Opsi = baris bernomor (kotak 20 px) dalam satu wadah bergaris `divide-y`; benar/salah diberi kotak nomor hijau/merah + ikon; opsi lain abu.
- Callout ok/bad memakai `bg-status-*-bg` tanpa opasitas; "Next"/"See score" primary di kaki (disabled sebelum menjawab); skor `text-title` tanpa kotak; Review plain, Try again secondary.
- Angka 1-9 memilih opsi bila ada, hanya saat fokus di dalam kuis (listener di wadah, tidak global agar tidak mencuri ketikan komposer).
- Uji Electron: `node apps/desktop/test/25b-4-kuis-interaksi.mjs docs/status/komparasi/bukti/fase-25b-4` (butuh `npm run build -w @works/ui`); data terisolasi. Bukti: `docs/status/komparasi/bukti/fase-25b-4/` (app dan `mockup-*.png`, `hasil-25b-4.json`).
- Perbandingan mockup (`apps/desktop/test/mockup-ukur.mjs`, toleransi 0,5 px): padding, gap, ukuran/berat/warna teks, latar, radius, tinggi opsi/baris/kotak nomor/bar/callout. Diperbaiki mengikuti mockup: padding opsi/baris 9 px (`py-2.25`), radius kotak nomor 6 px (`rounded-item`), warna teks callout salah `text-status-danger-text`, tinggi opsi 44 px di lebar <768 (aturan global `[data-chat-page] button{min-height:40px}` menimpanya; dipakai `min-h-11!`).
- Selisih yang DICATAT (bukan gagal), butuh keputusan di luar irisan: (1) tombol Next/Review/Try again memakai primitif `Button` (12/600, tinggi 28) vs `.btn` mockup (13/400, 26,8); (2) h4 pertanyaan: mockup tanpa gaya (14/700), rencana menetapkan 15/600, dipakai 15/600; (3) token global: line-height skala teks 1,4/1,3 vs 1,45 mockup (tinggi qtop/callout/skor beda 0,6-3 px), `--status-*-bg` .12 vs `--bg-*` mockup .16/.18, `--destructive` gelap; (4) baris skor mockup menampilkan jawaban benar di baris benar dan "Correct: …" di baris salah, app menampilkan "Your answer: …" (teks UI tidak diubah).
