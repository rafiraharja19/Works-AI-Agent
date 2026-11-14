# p11-2m-audit-masukan-b

- **Judul:** 14b 11.2m Audit masukan demo ulang (audit saja)
- **Branch:** `fase-14b-p11-2m-audit-masukan-b`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2, masukan pemilik 2026-11-14 kedua

## Brief

Pemilik menguji demo ulang 11.2k dan mengirim 7 butir masukan dengan 6 foto. Semuanya ada di `docs/design/foto-11-2-pemilik-b/masukan.md`. **Audit saja: jangan ubah kode, mockup, seed, atau gerbang.**

Format laporan sama dengan audit 11.2a (`docs/status/uji-14b/p11-2a/laporan.md`). Untuk tiap butir:
- keadaan sekarang, dengan PNG Electron 1280 terang+gelap dari `main` terbaru;
- akar di kode (berkas dan baris);
- konflik dengan mockup atau keputusan tercatat (`docs/design/rencana-p11-2-perbaikan.md` P1–P9, `docs/status/perbaikan-pasca-audit-14b.md`, `docs/design/apple-design.md` §11). Tulis sebagai pertanyaan pilihan ganda untuk pemilik, rekomendasi pertama;
- usulan sub-phase kecil (berkas, kriteria selesai, mana yang boleh paralel).

Catatan per butir:
1. **Sources:** jawaban memuat tautan sumber (pill favicon + link), tapi kartu Sources di rail menulis "0 · No sources for this answer". Telusuri dari mana kartu Sources mengambil data: frame SSE sumber/citation dan web search, `source-answer.ts`, `inspector/sources-card.tsx`. Apakah tautan markdown di jawaban, tanpa tool web search, memang tidak dihitung? Periksa juga efek 11.2b (PR 477) pada pemilihan jawaban.
2. **Terminal:** tombol aktif dengan tooltip "Open terminal in home" (11.2i, PR 486), tapi tidak membuka apa pun. Reproduksi dengan klik OS nyata di demo (`npm run demo:semua`) dan di build. Periksa:
   - IPC `desktop:open-terminal`;
   - `spawn powershell.exe` (`windowsHide`, `detached`, `stdio`, `unref`);
   - galat yang ditelan;
   - perbedaan dev/demo vs build terpaket.

   Bandingkan dengan tombol Folder.
3. **Jawaban terlalu kiri:** sidebar riwayat tertutup + rail terbuka. Ukur posisi kolom jawaban di 1280/1488/1712. Telusuri aturan lebar/offset kolom chat saat rail melayang (5.8, breakpoint wide 1560/medium 1048).
4. **Tasks, Schedule, Knowledge:** inventaris semua beda gaya terhadap Settings (komponen kit `PaneHeading`/`PaneCard`/`Row`/`FormRow` 11.2d, tipografi, tombol, segmented). Pemilik juga minta ukuran teks lebih besar, sehingga ukuran acuan perlu diputuskan pemilik. Buat tabel halaman | elemen | sekarang | acuan Settings. Catat apakah "Schedule" adalah halaman/segmen tersendiri atau bagian Tasks.
5. **Tombol API key** (Save/Test/Remove, Models & keys › API keys): ukuran tombol dibanding tombol Settings lain (mis. "Edit", "Fallbacks"). Cari komponen dan kelasnya.
6. **Tombol jendela saat Settings terbuka:** overlay Settings meredupkan halaman, tapi area tombol minimize/maximize/close tetap terang (foto 5, sudut kanan atas putih). Telusuri:
   - `titleBarOverlay` / `setTitleBarOverlay` Electron (warna, symbolColor);
   - z-index overlay vs wilayah tombol jendela;
   - bagaimana tema mengubah warna overlay.

   Usulkan cara agar warnanya ikut redup, terang dan gelap.
7. **Toggle sidebar** di header halaman Tasks, Schedule, Knowledge (foto 6 di halaman Inbox; ikon panel di kiri judul). Pemilik minta dihapus. Catat semua halaman yang memilikinya dan konflik dengan 5.6/11.2h, yaitu cara membuka sidebar saat tersembunyi.

Hasil:
- `docs/status/uji-14b/p11-2m/laporan.md` + PNG: per butir, daftar pertanyaan pemilik, dan pemecahan sub-phase;
- commit + push, PR, lapor. **Jangan merge.**

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md`;
- laporan 11.2a, 11.2d, 11.2i;
- `docs/design/foto-11-2-pemilik-b/masukan.md` beserta fotonya.

Aturan:
- DB nyata tidak disentuh. Pakai folder demo sendiri (`WORKS_DEMO_DIR`), karena demo pemilik mungkin sedang terbuka di `D:\VSCode\Works-demo-data`. Jangan tutup proses demo milik pemilik.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan;
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR laporan audit terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Perbaikan masukan demo pertama (11.2b–11.2l) sudah merge. Demo ulang 11.2k memunculkan 7 masukan baru. Pemilik minta audit dulu. Pemilik memutuskan semua pilihan visual. Main chat (Opus) memecah hasil audit menjadi sub-phase perbaikan. Balas bahasa Indonesia, ringkas.
