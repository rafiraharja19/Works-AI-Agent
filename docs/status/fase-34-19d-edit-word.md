# Status 34.19d: edit Word di tab

Cabang `fase-34-19d-edit-word`, worktree `D:/Works-AI-Agent/fase-34-19b-tampilan-asli`.
Acuan: `docs/design/rencana-office-asli-edit.md` (baris 34.19d), `docs/design/uji-pustaka-office-34-19a.md` §9.7.

## Tinjauan PR #1149 (sesi 3, `task_96e5517f4019`)

Selesai: ketikan tidak lagi hilang saat editor memuat ulang (`apps/ui/src/lib/docx-edit.ts`, `docx-edit-host.tsx`).

- Byte lama yang tiba sesudah simpan: disk dibaca lagi (`files.read`, tanpa dialog atau izin baru) sebelum memuat ulang.
  `files.edit` baru dipanggil bila disk memang berubah.
- Editor lama hidup sampai `onReady` editor baru; bila sempat diketik, editor baru dibuang dan spanduk bentrok tampil.
- "Save changes" saat simpan masih berjalan: menunggu, lalu menyimpan ketikan terakhir. Pesan gagal diganti
  "Not all changes to <nama> were saved. The tab stays open."
- Penjaga Quit di `main.mjs` dan `lifecycle.mjs`: disetujui koordinator.
- Keempat tes baru gagal pada kode lama (4/4 assertion), lulus sesudahnya. Vitest `file-preview`, `workspace`,
  `lib/workspace`, `primary-buttons`, `design-tokens` 389/389; typecheck; eslint berkas yang diubah bersih.

**Belum dikerjakan (sesi dihentikan karena batas 2 compact). PR belum siap diajukan:**

1. Build UI (`npm run build` di `apps/ui`), lalu Electron belum dijalankan sama sekali sesudah perbaikan ini.
2. Tambah cek Electron "berubah di luar saat bersih": editor asli harus menampilkan isi baru. `onReady` pada lapisan
   `invisible` belum terbukti; bila tidak terpanggil, isi lama tetap tampil tanpa spanduk.
3. Tambah cek Electron tombol "Quit without saving" sungguhan (`WORKS_TEST_UNSAVED_RESPONSE=0`, data sementara):
   proses keluar, berkas di disk tidak berubah.
4. Jalankan skrip Electron lima kali berturut-turut, laporkan tiap jalan (cetak keadaan editor bila gejala 18/20 muncul).
5. Perbarui badan PR #1149 dengan hasilnya.

Sebab gejala 18/20 terbukti mungkin di tes unit, **belum** dibuktikan sebagai sebab jalan Electron itu.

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
