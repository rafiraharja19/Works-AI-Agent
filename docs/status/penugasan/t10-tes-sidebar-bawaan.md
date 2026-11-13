# t10-tes-sidebar-bawaan

- **Judul:** 14b T10 Tes sidebar bawaan p5-1 dan g1
- **Branch:** `fase-14b-t10-tes-sidebar-bawaan`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 T-n (tes basi) ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md))

## Brief

Empat kasus tes Electron sudah gagal di `main` sejak sebelum 11.1f. Bukti baseline ada di `docs/status/uji-14b/p11-1f/laporan.md` baris 18–23.

`apps/desktop/test/p5-1-wadah-sidebar-interaksi.mjs`:
- Kasus "toggle toolbar: rail -> expanded" dan "kolom chat kembali ke posisi awal" (2 kasus × 4 kombinasi).
- Penyebab: toolbar chat `bare` (5.6, commit 4d2a3d22) tidak lagi punya tombol "Toggle sidebar".

`apps/desktop/test/g1-sidebar-interaksi.mjs`:
- Kasus "label grup 11 px" (terang+gelap).
- Kode memakai 12 px, sesuai mockup `.grp`.

Kerjakan:
1. Pastikan penyebabnya (baca 5.6 dan mockup).
   - p5-1: ganti jalur toggle di tes ke kontrol yang ada sekarang (tombol tutup sidebar di header atau pintasan), dan tetap uji bahwa kolom chat kembali ke posisi awal.
   - g1: sesuaikan nilai ke 12 px bila mockup `.grp` memang 12 px, lalu perbaiki dokumen yang masih menyebut 11 px.
2. **Jangan melonggarkan assert.** Tiap kasus tetap menguji perilaku yang sama. Bila ternyata UI yang salah (misalnya toggle seharusnya ada), berhenti dan tanya main chat.
3. Jalankan p5-1, g1, dan p2-5 terang+gelap. Semua harus lulus.
4. Tulis laporan singkat di `docs/status/uji-14b/t10/laporan.md`, buka PR, lalu lapor ke main chat. **Jangan merge.**

Batas: hanya berkas tes Electron dan dokumen yang menyebut nilai lama. `apps/ui/src` tidak diubah.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-perbaikan-gerbang.md` (keputusan G-1..G-3);
- `docs/design/gerbang-mockup.md` (sejak 11.1e gerbang memotret elemen yang sama di kedua sisi);
- laporan `docs/status/uji-14b/p11-1c/laporan.md`, `p11-1d/laporan.md`, `p11-1e/laporan.md`, `p11-1g/laporan.md` (definisi tiap beda).

Aturan:
- Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Berhenti dan tanya main chat bila mockup diam, bertentangan antarseksi, atau bertentangan dengan keputusan pemilik di `docs/status/perbaikan-pasca-audit-14b.md` atau `docs/design/apple-design.md` §11. Jangan menebak. Pemilik memutuskan semua pilihan visual.
- Sidebar sekarang 280 px. Breakpoint chat: wide 1560, medium 1048 (11.1f).
- Pakai `WORKS_DATA_DIR` sementara. DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, dan `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Bila ada tes gagal, jalankan baseline di `origin/main` dulu sebelum menyebutnya bawaan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka, atau perubahan menyentuh lebih dari 2 berkas tambahan di luar brief.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Gelombang 1 sudah merge: 11.1e gerbang+seed (PR 455), 11.1f sidebar (PR 453), 11.1g kartu (PR 454). Pemilik (2026-11-13) memilih semua beda UI nyata diperbaiki mengikuti mockup. Gelombang 2 = 11.1h, 11.1i, 11.1j, berjalan paralel dengan berkas terpisah. T10 menyusul. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
