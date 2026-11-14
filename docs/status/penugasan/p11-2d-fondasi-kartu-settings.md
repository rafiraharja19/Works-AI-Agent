# p11-2d-fondasi-kartu-settings

- **Judul:** 14b 11.2d Fondasi kartu Settings
- **Branch:** `fase-14b-p11-2d-fondasi-kartu-settings`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2 gelombang 1 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md))

## Brief

Fondasi untuk menyeragamkan Settings mengikuti contoh benar foto 3 (Appearance › General). Nilai acuan terukur ada di laporan 11.2a §3 "Acuan": kartu tanpa latar, radius 12, border 0,5 px, baris `px-3.5 py-[9px]` bergaris 0,5 px, label 13/400, deskripsi 12/400 di bawah label, judul kelompok 12/500 di luar kartu.

Akar umum (laporan §3 "Akar umum"):
1. `Card` di `settings/kit.tsx` (rounded-lg, border 1 px, `bg-card`, judul 15/600, tanpa garis);
2. `rounded-card` tanpa token (radius 0) di `usage-section.tsx` dan `chat-chapters.tsx:173`;
3. `bg-card` di kartu acuan;
4. `SegmentedControl` varian `default` memotong teks (foto 7);
5. judul turunan 14/600.

Kerjakan:
1. Satu set komponen bersama di `settings/kit.tsx` (atau berkas bersama yang sudah ada): `PaneHeading`, `PaneCard`, `PaneRow`/`Row`, dengan deskripsi di bawah label, 0,5 px, 9×14, tanpa latar. Pindahkan dari `appearance-section.tsx` dan `usage-section.tsx` supaya keduanya memakai yang sama.
2. Sediakan varian baris form untuk P3: label + deskripsi, lalu textarea/input di baris sendiri selebar kartu.
3. `Card` lama dibuat memakai gaya acuan (judul 13/500 di dalam kartu bila memang perlu judul, mis. mockup `.ch`), tanpa latar dan dengan garis antar anak. Atau tandai deprecated bila 11.2e/11.2f akan menggantinya; pilih yang diff-nya paling kecil dan catat di PR.
4. `rounded-card`: definisikan sebagai alias radius 12 di `styles.css`, atau ganti pemakaiannya dengan `rounded-xl`. Tambah tes pengunci di `design-tokens.test.ts`: setiap kelas `rounded-*` yang dipakai harus memetakan ke token terdefinisi.
5. `ui/segmented-control.tsx` varian `default`: label tidak terpotong (lebar mengikuti isi, atau `min-w-max`). Periksa semua pemakaiannya tetap rapi.
6. Uji:
   - vitest;
   - `test:ui-sweep` Settings;
   - PNG Electron 1280/1712 terang+gelap pane Appearance, Usage, dan satu pane pemakai `Card` (mis. Personal) dibandingkan dengan foto 3.
7. Laporan `docs/status/uji-14b/p11-2d/laporan.md`: daftar API komponen untuk dipakai 11.2e/11.2f, PNG. Lalu PR, lapor. **Jangan merge.**

Batas: berkas di tabel rencana untuk 11.2d (`styles.css`, `design-tokens.test.ts`, `ui/segmented-control.tsx`, `settings/kit.tsx`, `usage-section.tsx`, `appearance-section.tsx`, `chat-chapters.tsx`). Pane lain tidak dirombak (11.2e/11.2f), kecuali perubahan `Card` otomatis memengaruhinya. Bila lebih dari 12 berkas, berhenti dan tanya main chat. Code font (11.2c) tidak dikerjakan di sini.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md` (keputusan P1–P7);
- laporan audit `docs/status/uji-14b/p11-2a/laporan.md`;
- masukan pemilik `docs/design/foto-11-2-pemilik/masukan.md` beserta fotonya;
- `docs/design/gerbang-mockup.md`.

Aturan:
- Keputusan P1–P7 di rencana mengalahkan mockup lama. Bila mockup diam atau ada pilihan visual baru, berhenti dan tanya main chat.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Gelombang 1 berjalan paralel (11.2b, 11.2d, 11.2g). Jangan sentuh berkas milik sesi lain (lihat tabel rencana).
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Demo 11.2 memunculkan masukan pemilik 2026-11-14. Audit 11.2a (PR 474) dan keputusan P1–P7 (PR 475) sudah merge. Gelombang 1 = 11.2b, 11.2d, 11.2g, paralel. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
