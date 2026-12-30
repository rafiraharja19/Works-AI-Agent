# Status: Menu `/` berikon dan chip perintah (38.1, 38.1b, 38.2)

- **Tahap:** 38.1 selesai di branch `daftar-perintah` (belum merge); berikutnya 38.1b lalu 38.2.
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
