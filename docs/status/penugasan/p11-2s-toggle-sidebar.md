# p11-2s-toggle-sidebar

- **Judul:** 14b 11.2s Hapus toggle sidebar di toolbar halaman
- **Branch:** `fase-14b-p11-2s-toggle-sidebar`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo ulang, gelombang 1

## Brief
`app-toolbar.tsx:14` menggambar tombol "Toggle sidebar" di semua `AppToolbar` non-`bare`: Inbox, Tasks, Knowledge, Set up Works, Pair this device. Keputusan pemilik P16 (`docs/design/rencana-p11-2-perbaikan.md`):
- tombol dihapus pada lebar ≥900 px;
- tombol tetap tampil di <900 px, karena sidebar overlay di sana dan tombol ini satu-satunya pembuka tanpa keyboard;
- sidebar `hidden` dibuka dengan `Ctrl+\`, sama seperti Chat (5.6).

Kerjakan:
- Sembunyikan tombol pada ≥900 px. Pakai breakpoint/aturan yang sama dengan sidebar overlay (cari konstanta 900 di `app-shell.tsx`; jangan buat angka baru). Tombol tetap ada di <900 px dengan perilaku sekarang.
- Perbarui tes unit toolbar dan uji Electron yang mengunci tombol (`p5-1-wadah-sidebar-interaksi.mjs`, `p5-6-toolbar-chat-interaksi.mjs`, atau yang lain; cari dengan grep `Toggle sidebar`).
- Pastikan judul toolbar tetap rata dan wilayah drag tetap benar setelah tombol hilang.

Selesai bila:
- PNG terang+gelap Inbox/Tasks/Knowledge pada 1280 (tanpa tombol) dan 800 (tombol ada, membuka overlay);
- vitest + uji Electron terkait hijau;
- laporan `docs/status/uji-14b/p11-2s/laporan.md`;
- PR terbuka. **Jangan merge.**

Batas: `app-toolbar.tsx` dan tes. Jangan ubah isi halaman Tasks/Knowledge (11.2t0 menyusul setelah ini).

Baca: `CLAUDE.md`, laporan 11.2m butir 7 (`docs/status/uji-14b/p11-2m/laporan.md`), `docs/design/rencana-p11-2-perbaikan.md` (P5, P16).

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik/sesi lain;
- jangan akhiri giliran saat tugas latar berjalan; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gerbang akhir P11. Audit 11.2m (PR 494) memeriksa 7 masukan demo ulang; keputusan pemilik P10–P16 ada di `docs/design/rencana-p11-2-perbaikan.md`. Pemilik memutuskan semua pilihan visual: bila ada pilihan visual baru, berhenti dan tanya. Balas bahasa Indonesia, ringkas.
