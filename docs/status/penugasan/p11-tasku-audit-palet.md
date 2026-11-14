# p11-tasku-audit-palet

- **Judul:** 14b Tasku light: audit palet (baca saja)
- **Branch:** `fase-14b-tasku-audit-palet`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P27 tema Tasku light, langkah 1 (audit)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Keputusan pemilik P27 (`docs/design/rencana-p11-2-perbaikan.md`, bagian "Saran pemilik: tema Tasku light"): tema baru **Tasku light** di Settings > Appearance (System / Light / Dark / Tasku light). Light Apple tetap ada.

**Izin akses `D:\VSCode\TaskuBuddyWebDevelopment`: BACA SAJA.** Dilarang:
- menulis, mengubah, atau menghapus berkas di sana;
- `git` yang mengubah apa pun; `npm`, build, atau menjalankan skrip;
- membuka `.env`, kunci, atau rahasia;
- Supabase MCP atau koneksi database.

Cukup `Read`/`Grep`/`Glob` pada berkas tema (CSS, konfigurasi Tailwind, token, komponen dasar).

Kerjakan:
1. Inventaris palet mode light TasKU: latar halaman, permukaan/kartu, sidebar, teks utama/sekunder/tersier, garis, aksen/brand, status (sukses/peringatan/bahaya/info), fokus, seleksi; juga radius, bayangan, dan font bila khas. Catat berkas sumber dan nilainya.
2. Peta ke token Works (`apps/ui/src/styles.css`, blok light: `--bg`, `--bg-elev`, `--card`, `--fg`, `--muted`, `--accent`, `--grouped-bg`/`--grouped-card` bila PR 515 sudah merge, dst.). Tabel: token Works → nilai Tasku → sumber. Tandai token Works tanpa padanan, dengan usulan nilai.
3. Kontras: rasio teks utama/sekunder di latar dan kartu, aksen di latar (target WCAG AA: 4,5:1 teks, 3:1 komponen). Tandai yang gagal.
4. Pratinjau statis: `docs/design/tasku-light/pratinjau.html` (swatch + contoh kartu Settings, sidebar, tombol, chat memakai token yang dipetakan), render PNG lewat browser headless (Playwright/Chromium yang ada di repo). **Bukan uji Electron.**
5. Daftar pertanyaan visual untuk pemilik (pilihan ganda, rekomendasi pertama), mis. aksen, latar sidebar, warna kartu, font.

Keluaran: `docs/design/tasku-light/laporan.md` + pratinjau HTML/PNG. Tanpa ubah kode aplikasi. PR dokumen terbuka. **Jangan merge.**

**Titik berhenti:** perlu menjalankan apa pun di folder TasKU, atau berkas tema tidak ditemukan → berhenti dan lapor.

Aturan: commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Pemilik ingin mode light aplikasi TasKU (proyek web pemilik di `D:\VSCode\TaskuBuddyWebDevelopment`) tersedia di Works sebagai tema tambahan. Folder itu biasanya terlarang; pemilik memberi izin baca saja untuk audit ini. Implementasi tema menyusul setelah 11.2za/11.2zb dan setelah pemilik menjawab pertanyaan visual. Main chat (Opus) memeriksa laporan; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
