# Status 34.19d: edit Word di tab (serah terima)

Cabang `fase-34-19d-edit-word` (dari origin/main), worktree `D:/Works-AI-Agent/fase-34-19b-tampilan-asli`.
Task `task_fe9babad1017`. Sesi berhenti karena batas 2 kali compact. **Belum selesai, belum ada PR, jangan merge.**

Acuan: `docs/design/rencana-office-asli-edit.md` (OE-1..OE-7, baris 34.19d), `docs/design/uji-pustaka-office-34-19a.md` §9.7,
`docs/status/fase-34-19c-simpan-aman.md`.

## Sudah ditulis

- `@docx-editor.dev/react` dan `core` 2.46.0 di workspace UI (commit tersendiri). Jangan `npm ci`/`npm install` lagi: folder
  `node_modules` dipakai worktree lain lewat junction. Sesudah `npm ci` awal, biner Electron perlu
  `node node_modules/electron/install.js` (sudah dijalankan).
- `apps/ui/src/lib/docx-edit.ts`: sesi edit per tab, simpan lewat jalur 34.19c, bentrok, jaga tutup tab.
- `components/file-preview/docx-edit-host.tsx` (editor, dimuat dinamis, root React sendiri supaya suntingan bertahan saat
  FileTab dilepas), `unsaved-dialog.tsx`, perubahan `file-tab.tsx` (Edit, Save, Done, banner, pemberitahuan).
- `lib/workspace/store.ts` (`setCloseGuard`), `workspace-provider.tsx`, `workspace-split-view.tsx` (`<UnsavedDialog />`),
  `workspace-tab-pill.tsx` (titik belum disimpan).
- Penjaga keluar aplikasi: `apps/desktop/src/main.mjs` + `lifecycle.mjs` (tambahan di luar daftar tugas; koordinator boleh
  menolaknya).
- Tes `file-tab-edit.test.tsx` dan skrip `apps/desktop/test/34-19d-edit-word-interaksi.mjs`.

## Verifikasi apa adanya

- **Vitest terfokus GAGAL: 92 lulus, 52 gagal dari 144** (15 berkas: `components/file-preview/file-tab*`,
  `components/workspace/workspace-{split-view,provider,tab-bar}`, `lib/workspace`). Kegagalan yang dilihat ada di
  `file-tab-edit.test.tsx` dan `file-tab.test.tsx` (tes lama): badan halaman kosong `<div />`, jadi render `FileTab` roboh.
  **Penyebab belum ditemukan.** Urutan hook sudah diperiksa (tidak ada early return di `FileTab`). Sebagian berkas berubah
  saat tes berjalan, dan `<UnsavedDialog />` ditambahkan sesudahnya. Laporan: `apps/ui/.vitest/json/output.json`.
- Typecheck, lint, build, skrip Electron: **belum dijalankan sama sekali**.
- Tes alur ditulis lebih dulu, tetapi tidak pernah dijalankan dalam keadaan gagal sebelum implementasi.

## Sisa pekerjaan (berurutan)

1. Perbaiki 52 kegagalan. Mulai dengan satu berkas: `rtk vitest run src/components/file-preview/file-tab.test --maxWorkers=2`
   (dari `apps/ui`), cari galat render pertama di konsol.
2. `typecheck`, `lint`, `build` (satu per satu, memori bebas ≥900 MB).
3. Jalankan skrip Electron (belum pernah dijalankan; anggap selektornya belum teruji). Periksa juga Ctrl+S di dalam editor,
   bentrok pintasan global, ukuran editor, CSP, penjaga keluar (`WORKS_TEST_UNSAVED_RESPONSE`, belum ada di skrip).
4. Screenshot ke `docs/design/screenshots/34-19d/`, minta persetujuan pemilik.
5. Bukti simpan ulang (ada di skrip): contoh di `D:\Works-AI-Agent\_tmp-uji-office-34-19a\samples` (`kaya.docx`, `ttd.docx`).
   Word 16 terpasang. Antarmuka menyatakan komentar, grafik, dan revisi "Saving keeps them": **belum dibuktikan**.
6. Catat keputusan di `docs/design/works-design.md` Lampiran A, baca `docs/contracts/git-ci-release.md` (belum dibaca),
   buka PR ke `main` dengan checklist §13, kawal `ci-ok`, jangan merge.

## Batas yang diketahui

Bilah alat editor selalu terang. Dialog keluar aplikasi hanya "Quit without saving" atau "Cancel". Muat ulang jendela dan
penghapusan tim tidak dijaga.
