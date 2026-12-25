# Status 34.19d: edit Word di tab

Cabang `fase-34-19d-edit-word`, worktree `D:/Works-AI-Agent/fase-34-19b-tampilan-asli`.
Acuan: `docs/design/rencana-office-asli-edit.md` (baris 34.19d), `docs/design/uji-pustaka-office-34-19a.md` §9.7.

## Selesai (sesi 2)

- Akar 52 tes gagal: `session` dipakai sebelum dideklarasikan di `file-tab.tsx` (TDZ), sehingga `FileTab` kosong.
- Diperbaiki juga: editor memuat ulang tanpa henti bila byte tab lebih lama dari yang disunting; "Save a copy" menghapus
  spanduk bentrok; bilah judul editor menulis "Untitled".
- Vitest terfokus 186/186 (25 berkas, sebelum ubahan judul; tes edit 9/9 sesudahnya), unit desktop 89/89, typecheck,
  lint (0 galat), build. Editor ada di chunk `docx-edit-host-*` yang tidak dimuat `index.html`.
- Electron `apps/desktop/test/34-19d-edit-word-interaksi.mjs` 39/39, termasuk bukti simpan ulang `contoh.docx` dan
  pembukaan di Word 16 (tanpa perbaikan; jumlah paragraf, komentar, revisi, tabel, objek sama).
- Satu jalan sebelumnya gagal (18/20): sesudah simpan, Ctrl+W menutup tab `Plan.docx` tanpa dialog. Dugaan (belum
  terbukti): ketikan kedua tidak tercatat saat mesin sibuk. Tidak terulang; cek "ketikan sesudah simpan tercatat" kini
  mencetak keadaan editor bila terjadi lagi.
- Screenshot: `docs/design/screenshots/34-19d/`. **Menunggu persetujuan pemilik sebelum merge.**

## Batas yang diketahui

Bilah alat editor selalu terang. Dialog Quit hanya "Quit without saving" atau "Cancel". Muat ulang jendela dan penghapusan
tim tidak dijaga. Tanda tangan digital asli, IME, dan pembaca layar belum diuji. Quit sungguhan (tombol
"Quit without saving") tidak diuji di Electron, hanya Cancel.
