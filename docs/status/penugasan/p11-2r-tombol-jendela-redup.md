# p11-2r-tombol-jendela-redup

- **Judul:** 14b 11.2r Tombol jendela ikut redup
- **Branch:** `fase-14b-p11-2r-tombol-jendela-redup`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2, masukan demo ulang, gelombang 2

## Brief
Saat Settings atau modal lain terbuka, halaman meredup, tetapi strip minimize/maximize/close tetap terang. Strip itu adalah `titleBarOverlay` asli Windows, warnanya tetap (`#fff`/`#1c1c1e`), dan digambar OS di atas konten web. Backdrop `--overlay` tidak bisa menutupinya. Audit 11.2m butir 6 (`docs/status/uji-14b/p11-2m/laporan.md`):
- `theme.mjs:29-31`;
- `main.mjs:558` (`setTitleBarOverlay` hanya dari `desktop:set-theme`);
- `dialog.tsx:25`, `alert-dialog.tsx:19`;
- `styles.css:228,289` (`--overlay` hitam 40 % terang, 60 % gelap).

Keputusan pemilik P15 (`docs/design/rencana-p11-2-perbaikan.md`):
- strip ikut redup selama ada lapisan redup: semua modal (Settings, dialog konfirmasi, dialog lain), pratinjau layar penuh, dan lightbox;
- warna solid hasil campuran dengan alfa `--overlay`, terang dan gelap.

Kerjakan:
- IPC `desktop:set-title-bar-dim` di `main.mjs` + `preload.cjs`. Argumen hanya boolean, validasi tipe, `assertTrusted` seperti IPC lain.
- Proses utama menghitung warna dari tema + status redup di `theme.mjs`:
  - latar = `background` dicampur hitam dengan α;
  - simbol = `foreground` dicampur hitam dengan α;
  - α = 0,4 terang dan 0,6 gelap.

  `desktop:set-theme` menghormati status redup. Uji dulu apakah `titleBarOverlay.color` menerima alfa. Audit mengasumsikan tidak, sehingga dipakai warna solid. Kunci nilai α terhadap `styles.css` dengan tes, seperti pengunci `THEME_COLORS`.
- Renderer: satu penghitung lapisan redup di `lib/api.ts` atau modul kecil. Naik saat lapisan dipasang, turun saat dilepas, kirim IPC hanya saat berganti 0↔1. Lapisan redup yang ikut:
  - `DialogOverlay`;
  - `AlertDialogOverlay`;
  - pratinjau layar penuh (`chat-artifact-diagram`, `chat-file-preview-panel`, atau komponen layar penuh lain);
  - lightbox gambar.

  Cari semua lapisan redup yang ada dengan grep `--overlay` / `bg-(--overlay)`. Di luar Electron (browser/dev), panggilan diabaikan.
- Animasi redup Radix vs perubahan warna OS seketika boleh, selama tidak ada kedip terang setelah ditutup.

Selesai bila:
- PNG `PrintWindow` jendela asli, terang+gelap: tanpa modal, Settings terbuka, dialog konfirmasi, pratinjau layar penuh, lightbox, dan setelah ditutup;
- strip terlihat sama redup dengan halaman dan kembali normal setelah ditutup;
- tema diganti saat Settings terbuka tetap benar;
- tes unit `theme` + tes Electron hijau; vitest UI hijau;
- laporan `docs/status/uji-14b/p11-2r/laporan.md`;
- PR terbuka. **Jangan merge.**

Batas: `apps/desktop/src/main.mjs`, `preload.cjs`, `theme.mjs`, tesnya, `apps/ui/src/lib/api.ts`, `ui/dialog.tsx`, `ui/alert-dialog.tsx`, komponen pratinjau/lightbox. Jangan sentuh `components/settings/**` (11.2q) dan `sources-card.tsx` (11.2n).

Baca: `CLAUDE.md`, laporan 11.2m butir 6, `docs/design/rencana-p11-2-perbaikan.md` (P15), `docs/design/apple-design.md` (jendela).

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik/sesi lain;
- jangan akhiri giliran saat tugas latar berjalan; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gerbang akhir P11. Audit 11.2m (PR 494) memeriksa 7 masukan demo ulang. Keputusan pemilik P10–P16 ada di `docs/design/rencana-p11-2-perbaikan.md`. Gelombang 1 (11.2o terminal di `path-ipc.mjs`) sudah merge. Pemilik memutuskan semua pilihan visual. Balas bahasa Indonesia, ringkas.
