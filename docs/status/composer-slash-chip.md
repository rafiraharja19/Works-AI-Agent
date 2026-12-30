# Status: Menu `/` berikon dan chip perintah (38.1, 38.1b, 38.2)

- **Tahap:** 38.1 merge (#1245). 38.2a (chip di editor) di branch `chip-editor`, menunggu persetujuan gambar pemilik; berikutnya 38.2b lalu 38.2c.
- **Rencana:** [rencana-composer-slash-chip.md](../design/rencana-composer-slash-chip.md)
- **Mockup:** [mockup-composer-slash-chip.html](../design/mockup-composer-slash-chip.html)
- **Pemeriksaan mockup:** uji interaksi jsdom 52 lulus, 0 gagal; kontras teks menu dan chip minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.

## 38.1 (daftar perintah)

- `apps/ui/src/lib/composer-commands.ts`: daftar, `availableCommands`, `filterCommands`, `tokenizeComposer`, `combineCommand` (§3). Parser `parse*Command` tidak diubah.
- Kotak menu kosong hilang (§1 no. 3); path seperti `/home/x` tidak membuka menu. Menu masih hanya di awal pesan; membuka setelah spasi/chip dikerjakan 38.2.
- Web remote: semua perintah `/` dan perintah plugin kini disembunyikan dari menu (rutenya tidak ada di `remote_access.ALLOWED`); sebelumnya tampil. Mengetiknya manual tetap diperlakukan seperti sebelumnya.
- Item KB-6 ada di daftar tetapi belum tampil: penangannya dipasang di 38.2. `tokenizeComposer` dan `combineCommand` belum dipakai UI.
- Sudah ada sebelumnya, tidak diubah: baris perintah tampil `//goal` (awalan `/` + nama).
- Bukti: [38-1-menu-perintah](../design/screenshots/38-1-menu-perintah/) lewat `apps/desktop/test/38-1-menu-perintah.mjs`; baris dan tinggi menu sama sebelum dan sesudah.

## 38.2a (chip di editor)

- `composerChip` (`lib/composer-commands.ts`): chip hanya untuk perintah di awal pesan yang diikuti spasi; mode harus sendirian; `/btw` tidak (tanpa parser); tanpa chip saat menjawab pertanyaan, tanpa penangan, dan di web remote. Draf tetap teks.
- `composer-editor.tsx`: chip `contenteditable="false"`; hapus, panah, pilih, klik, salin, potong, seret memakai teks sumbernya.
- Untuk 38.2b: menu `/` masih terbuka setelah `/goal ` (perilaku lama, sengaja tidak diubah); mode dari menu kini menyisipkan `/plan ` (berspasi).
- Batas yang diterima: chip tanpa argumen tepat sebelum baris baru kembali jadi teks bila diketik menempel di belakangnya (nilainya memang `/goalx`).
- Radius chip 8 px (`--radius-control`), bukan 7 px mockup: tes token melarang radius piksel mentah.
- Bukti: [chip-editor](../design/screenshots/chip-editor/) lewat `apps/desktop/test/38-2a-chip-interaksi.mjs` (97 cek, 0 gagal; terang dan gelap; 1280x800, 720x800, 720x600), termasuk GIF `chip-ketik-hapus.gif`. IME diuji lewat CDP, bukan IME Windows; salin, potong, tempel lewat event sintetis (clipboard pemilik tidak disentuh); seret hanya diuji di Vitest.
