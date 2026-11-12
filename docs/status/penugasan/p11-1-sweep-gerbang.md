# p11-1-sweep-gerbang

- **Judul:** 14b 11.1 Sweep gerbang akhir (12 seksi)
- **Branch:** `fase-14b-p11-1-sweep-gerbang`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 (gerbang akhir)

## Brief

Kerjakan sub-phase **11.1 Sweep gerbang** (rencana `docs/design/rencana-perbaikan-pasca-audit-14b.md` §P11). Ini **audit saja**: jangan memperbaiki kode UI. Temuan menjadi sub-phase baru yang diputuskan pemilik.

Langkah:
1. `git fetch origin`, branch `fase-14b-p11-1-sweep-gerbang` dari `origin/main`.
2. Siapkan prasyarat sesuai `docs/design/gerbang-mockup.md` (build `apps/ui`, `npm ci`, Python backend venv worktree).
3. `npm run gerbang:mockup -- --list`, lalu untuk **tiap seksi** yang punya skrip Works jalankan `--state all --widths 1280,1488,1712,1920 --themes light,dark --out <folder sementara di luar repo>`. Seksi tanpa skrip Works: foto sisi mockup saja dan catat "belum ada skrip/UI".
4. Bandingkan tiap pasangan. Catat beda yang tersisa per seksi/keadaan/lebar/tema: apa yang berbeda (ukuran, warna, jarak, teks, elemen hilang), seberapa parah (Besar / Sedang / Kecil), dan kemungkinan berkas penyebab.
5. Tulis `docs/status/uji-14b/p11-1/laporan.md`: tabel ringkasan per seksi (jumlah keadaan, lulus, beda), lalu daftar beda bernomor. Sertakan juga crash atau galat konsol bila ada (khusus 1488–1712: periksa crash #185).
6. Lampirkan PNG berdampingan untuk 1280 dan 1712 (terang + gelap) tiap seksi, plus PNG lebar lain hanya bila beda khusus di lebar itu. Simpan di `docs/status/uji-14b/p11-1/`. Jangan commit folder keluaran mentah.
7. Perbarui baris `11.1–11.3` di `docs/status/perbaikan-pasca-audit-14b.md` menjadi ◐ dengan tautan laporan.
8. PR, lalu lapor ke main chat: jumlah beda per tingkat dan 5 beda terbesar. **Jangan merge.**

Baca: `CLAUDE.md`; "Aturan kerja tiap sub-phase" dan §P11 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`; `docs/design/gerbang-mockup.md`; `docs/design/apple-design.md`.

Aturan:
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Jangan menilai "mana yang lebih bagus".
- Bila skrip gerbang perlu perbaikan kecil agar sebuah seksi bisa difoto (selector, klik keadaan), boleh, dicatat di PR. Bila perlu data seed atau UI baru: catat sebagai temuan, jangan dibuat.
- Aturan giliran: jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR laporan terbuka. Juga berhenti dan lapor bila sweep tidak bisa berjalan (Chrome/CDN/Electron) setelah dua percobaan.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit. P0–P10 selesai (terakhir 7.9b PR 439–441, 10.8 PR 127). P11 adalah gerbang akhir: 11.1 sweep (sesi ini), 11.2 demo dan uji ulang pemilik, 11.3 laporan akhir. Main chat (Opus) memeriksa PR dan merge. Balas bahasa Indonesia, ringkas.
