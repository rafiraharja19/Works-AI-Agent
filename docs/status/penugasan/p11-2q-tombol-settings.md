# p11-2q-tombol-settings

- **Judul:** 14b 11.2q Semua tombol Settings ukuran kecil
- **Branch:** `fase-14b-p11-2q-tombol-settings`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo ulang, gelombang 2

## Brief
Tombol Save/Test/Remove di Settings › Models & keys › API keys berukuran 32 px / 14 px (`<Button>` tanpa `size` jatuh ke `md`). Tombol Settings lain berukuran 28 px / 12 px (`size="sm"`). Audit 11.2m butir 5 (`docs/status/uji-14b/p11-2m/laporan.md`) mencatat berkas dengan tombol `md`:
- `keys-section.tsx:62,65,69,140`;
- `desktop-section.tsx` (6);
- `diagnostics-section.tsx` (3);
- `plugins-section.tsx` (4);
- `proactive-card.tsx` (2);
- dialog provider `providers-section.tsx:109,112,278,281`.

Keputusan pemilik P14 (`docs/design/rencana-p11-2-perbaikan.md`): **semua** tombol di Settings memakai `size="sm"` (28 px, 12 px), termasuk aksi utama form.

Kerjakan:
- Inventaris semua `<Button>` (dan tombol setara) di modal Settings: `apps/ui/src/components/settings/**`, `routes/settings.tsx`, serta dialog yang dibuka dari Settings. Ubah ke `size="sm"`.
- Input di baris yang sama dengan tombol (mis. input kunci 40 px) diselaraskan bila tingginya membuat baris janggal. Bila ini butuh pilihan visual, berhenti dan tanya pemilik (pilihan ganda, rekomendasi pertama).
- Tambah tes pengunci: tidak ada `<Button>` tanpa `size="sm"` di `components/settings`. Bentuknya tes statis seperti `motion.test.ts`, atau cara lain yang sederhana.
- Jangan ubah `button.tsx` (bawaan `md` tetap untuk halaman lain).

Selesai bila:
- PNG terang+gelap 1280: API keys, Desktop, Diagnostics, Plugins, Proactive, dialog provider;
- vitest, `test:ui-sweep` seksi Settings, gerbang mockup Settings hijau;
- laporan `docs/status/uji-14b/p11-2q/laporan.md` dengan tabel berkas | tombol | sebelum | sesudah;
- PR terbuka. **Jangan merge.**

Batas: hanya `components/settings/**` + tes. `sources-card.tsx` (11.2n) dan `ui/dialog.tsx` (11.2r) tidak disentuh.

Baca: `CLAUDE.md`, laporan 11.2m butir 5, laporan 11.2d (kit Settings), `docs/design/rencana-p11-2-perbaikan.md` (P3, P14).

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik/sesi lain;
- jangan akhiri giliran saat tugas latar berjalan; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gerbang akhir P11. Audit 11.2m (PR 494) memeriksa 7 masukan demo ulang. Keputusan pemilik P10–P16 ada di `docs/design/rencana-p11-2-perbaikan.md`. Gelombang 1 sudah merge. Pemilik memutuskan semua pilihan visual. Balas bahasa Indonesia, ringkas.
