# 34.19f: audit penutup berkas Office dan CSV

Dasar: `origin/main` `28811bdc4` (sesudah PR #1154). Auditor bukan penulis kode. Tidak ada kode yang diubah. Berkas dan skrip uji hanya di folder sementara dan sudah tidak ada di repo.

## Ringkasan

Dua temuan tinggi, tiga sedang, empat rendah. Di jalur tulis proses utama, tidak ada percobaan yang merusak isi berkas (metadata berkas lain soal, lihat R1). Celahnya ada di sisi halaman (ketikan hilang) dan di pemulihan cadangan (tidak ada tombolnya).

## Temuan

### T1 (tinggi): ketikan di `.docx` selama simpan berjalan hilang tanpa peringatan

**Status:** ditutup, `6bc41e7c8`.

- **Tempat:** `apps/ui/src/lib/docx-edit.ts:200` (`await editor.save`) dan `:223`–`:227` (`revision` dicatat **sesudah** serialisasi selesai).
- **Sebab:** pustaka menyerialisasi dokumen bertahap dan melepas kendali tiap 12 ms (`@docx-editor.dev/core`, fungsi `Hz`). Ketikan selama itu tidak dijamin ikut byte, tetapi sudah terhitung di `revision`. Sesudah simpan, `dirty` menjadi `false`.
- **Ulangi:** buka `.docx` besar, Edit, ketik, Ctrl+S, terus mengetik selama simpan berjalan, lalu tutup tab. Tab tertutup tanpa dialog; ketikan terakhir tidak ada di berkas.
- **Bukti:** tes Vitest sementara dengan editor tiruan yang `save()`-nya ditunda dan memanggil `onChange` di tengahnya: `saveEdit` melapor berhasil dan `window.__worksUnsaved()` = 0 (diharapkan lebih dari 0; tes gagal). Belum diulang dengan pustaka asli di Electron, dan lama serialisasi dokumen nyata tidak diukur.
- **Perbaikan terkecil:** catat `const revision = internal.revision` di `write` **sebelum** `editor.save(...)`, teruskan ke `send`. CSV tidak terdampak (serialisasinya seketika).

### T2 (tinggi): cadangan dibuat, tetapi tidak bisa dipulihkan dari aplikasi

**Status:** dikerjakan terpisah di PR #1159.

- **Tempat:** `apps/ui/src/components/file-preview/file-tab.tsx:687`–`:749` (menu "More actions" tanpa "Previous versions"). Tidak ada kode di `apps/ui/src` yang memanggil `file:versions` atau `file:restore`.
- **Sebab:** 34.19c sengaja tanpa UI; 34.19d dan 34.19e tidak menambahkannya dan tidak mencatat penundaan. `rollback.py` menolak baris `tool='file_save'`, jadi layar pemulihan lain juga tidak bisa.
- **Bertentangan dengan:** rencana §5 (`rencana-office-asli-edit.md:58`) dan mockup (`mockup-office-asli-edit.html:446`, `:448`, serta teks "Versi sebelumnya ada di menu titik tiga").
- **Ulangi:** simpan suntingan dua kali, lalu cari cara mengembalikan isi lama di aplikasi.
- **Akibat:** pengguna yang menimpa berkas (termasuk lewat "Overwrite") hanya punya blob bernama hash di folder data Works, selama 30 hari.
- **Perbaikan terkecil:** butir menu "Previous versions" pada tab `.docx` dan `.csv` dengan daftar dan tombol Restore, memakai IPC yang sudah ada (`versions`, `restore`; keduanya butuh id dari `file:edit`). Perlu persetujuan visual pemilik.

### S1 (sedang): memulai ulang backend membuang suntingan tanpa peringatan

**Status:** ditutup, `055192dab`.

- **Tempat:** `apps/desktop/src/main.mjs:631`–`:640` (`restartBackend` memuat layar splash tanpa memeriksa `__worksUnsaved`), dipakai dialog "The Works agent stopped unexpectedly" (`:568`–`:578`, tombol bawaan **Restart**) dan Settings → "Restart Works" (`desktop-section.tsx:148`; dialognya tidak menyebut perubahan yang belum disimpan). Tombol "Quit" pada dialog crash juga memanggil `quitApp()` langsung.
- **Ulangi:** Edit berkas, ketik, matikan proses backend, pilih Restart.
- **Status:** dari membaca kode; tidak dijalankan di Electron.
- **Perbaikan terkecil:** di `restartBackend` dan pada pilihan Quit di `onBackendCrashed`, pakai pemeriksaan dan `unsavedDialogOptions` yang sama dengan `requestQuit`.

### S2 (sedang): muat ulang jendela membuang suntingan

**Status:** ditutup, `b23585e96`.

- **Tempat:** `apps/desktop/src/main.mjs:954` (mengubah "allow remote images" memuat ulang jendela), `apps/ui/src/components/settings/diagnostics-section.tsx:270` dan `:353`, `apps/ui/src/components/route-pages.tsx:22`, `apps/ui/src/routes/__root.tsx:28`. Tidak ada `beforeunload` untuk sesi edit.
- **Ulangi:** Edit, ketik, buka Settings, ubah pilihan gambar jarak jauh.
- **Status:** dari membaca kode. Sudah tercatat sebagian di `fase-34-19d-edit-word.md:45` ("Muat ulang jendela dan penghapusan tim tidak dijaga"); jalur pengaturan gambar belum tercatat.
- **Perbaikan terkecil:** `beforeunload` saat ada suntingan, ditambah penangan `will-prevent-unload` di proses utama yang menampilkan dialog yang sama (dan meloloskan saat `state.quitting`).

### S3 (sedang): menghapus atau mengarsipkan Team meninggalkan suntingan yang tidak bisa dijangkau

**Status:** ditutup, `7d309a5c2` dan `a05316c63`.

- **Tempat:** `apps/ui/src/components/settings/team-section.tsx:173`.
- **Ulangi:** di Team B, Edit berkas dan ketik; hapus Team B di Settings. Tab tidak bisa dibuka lagi, tetapi dialog Quit masih menghitungnya.
- **Status:** dari membaca kode; sudah tercatat sebagai batas di status 34.19d.
- **Perbaikan terkecil:** sebelum `removeTeam`, bila tab Team itu punya suntingan, tolak dengan pesan "Save or discard your file changes first".

### R1 (rendah): menyimpan menghapus izin khusus, atribut Hidden, dan aliran data tambahan

**Status:** batas yang diterima pemilik (2026-12-25).

- **Tempat:** `apps/desktop/src/file-save.mjs:133`–`:157` (berkas sementara lalu `rename`).
- **Bukti:** berkas dengan ACL hanya-pengguna (tanpa warisan), atribut Hidden, dan aliran `:note` disimpan lewat `createFilePreview`. Sesudahnya ACL mengikuti folder (beberapa SID tambahan mendapat akses), Hidden hilang, aliran hilang. `Zone.Identifier` dipertahankan.
- **Perbaikan terkecil:** catat sebagai batas; atau ganti `rename` dengan `ReplaceFileW` (butuh kode native, keputusan pemilik).

### R2 (rendah): CSV satu kolom bisa terbaca terpecah sesudah diedit

**Status:** ditutup, `92eb28fc7`.

- **Tempat:** `apps/ui/src/lib/csv-document.ts:127` (hanya mengutip bila berisi pemisah berkas itu).
- **Ulangi:** `name\nann\nbob\n`, ubah `ann` menjadi `x; y; z`, simpan, buka lagi: pemisah terdeteksi `;` dan baris itu menjadi tiga kolom. Byte yang tersimpan sesuai ketikan.
- **Perbaikan terkecil:** kutip juga bila nilai berisi salah satu dari `,` `;` tab `|`.

### R3 (rendah): CSV dengan kutip yang tidak ditutup menelan sel baru

**Status:** ditutup, `f27294a3a`.

- **Tempat:** `apps/ui/src/lib/csv-document.ts:116`–`:134`.
- **Ulangi:** byte `"0,` (satu sel), isi kolom kedua, simpan, buka lagi: nilai baru berada di dalam sel pertama.
- **Perbaikan terkecil:** berkas dengan kutip tidak ditutup dibuka hanya-baca.

### R4 (rendah): berkas sementara bisa tertinggal

**Status:** batas yang diterima pemilik (2026-12-25).

- **Tempat:** `apps/desktop/src/file-save.mjs:139`–`:156`.
- Bila proses mati di tengah penulisan, `.~works-<uuid>.tmp` tetap di folder pengguna dan tidak pernah dibersihkan. Berkas asli utuh. Dari membaca kode.

## Yang dicoba dibuktikan rusak dan ternyata tahan

| Percobaan | Hasil |
|---|---|
| Dua izin tulis (dua tab atau jendela) menyimpan bersamaan | Satu berhasil, satu `changed`; satu cadangan; tidak ada campuran |
| Simpan ke berkas yang punya hard link | Nama lain tidak berubah |
| Berkas sementara tertinggal sesudah simpan normal | Tidak ada |
| Hanya-baca, dikunci, dihapus, diganti di luar, symlink/junction, izin dicabut, cadangan gagal, makro dan tanda tangan | `file-save.test.mjs` dan `file-preview*.test.mjs`: 64 tes, 63 lulus, 1 dilewati, 0 gagal |
| CSV acak `parseCsvDocument` + `encodeCsv` + `setCell`, tiga jalan 50–55 detik, lebih dari 90 ribu suntingan per jalan | Tanpa suntingan: byte identik. Disunting lalu dikembalikan: identik. Perbedaan saat dibuka ulang hanya R2, R3, dan karakter U+FEFF yang diketik di sel pertama |
| Agen atau perangkat remote memicu simpan | Penulisan hanya lewat IPC bingkai utama; rute cadangan backend butuh bukti HMAC proses utama; grep tidak menemukan `checkpoints` di `remote_access.py`, `remote_server.py`, `routers/remote.py`, `local_access.py`; daftar izin remote tidak dibaca penuh |

## Catatan

- Proses utama memberi izin tulis `.xlsx` walau UI tidak pernah mengedit Excel (rencana §7 hanya menyebut `.docx` dan `.csv`; rencana 34.19c memang memasukkan `.xlsx`). Menghapusnya dari `KINDS` mengecilkan permukaan.

## Permintaan jaringan dari dokumen

**Diuji, tidak ada temuan.** Electron nyata, data sementara, `apps/ui/dist` yang sudah ada, `allowRemoteImages: true` (CSP paling longgar), proxy perekam untuk Chromium. Empat berkas dengan gambar luar `TargetMode="External"`: `ext-embed.docx`, `ext-link.docx`, `ext-embed.xlsx`, `ext-link.xlsx` (dua `.xlsx` juga memuat hyperlink luar). Semua tampil di tampilan asli; kedua `.docx` juga dibuka di penyunting.

Permintaan yang keluar hanya `canary.invalid/alive` (dari proses utama, dibuat skrip) dan `control-img.invalid:443` (gambar kontrol dari halaman). Tidak ada permintaan ke `docx-*.invalid` atau `xlsx-*.invalid`. Pelanggaran CSP: 0. Hasil 6/6 `OK`.

Skrip `net.mjs` dari serah terima tidak bisa jalan apa adanya, jadi diperbaiki di folder sementara (bukan kode repo): pembangkitnya memotong sumber di komentar header; selektor penyunting salah (`.docx-editor .docx-page`); folder uji diberi izin `read`, sehingga Edit tertahan di dialog izin tulis (diberi `readwrite`).

## Tidak diperiksa

- R4: tidak dijalankan, hanya dibaca. (T1 dengan pustaka asli, S1, S2, S3 dijalankan di Electron sesudah perbaikan: `apps/desktop/test/34-19f-temuan-interaksi.mjs`.)
- Disk benar-benar penuh (hanya pemetaan `ENOSPC` dibaca); Quit saat simpan berjalan; pembaruan aplikasi terpasang (jalurnya lewat `requestQuit`, dibaca saja).
- Bom zip dan XML besar tidak dijalankan ulang; bergantung pada hasil 34.19b (123/123) dan tes `file-preview-media`.
- Perbandingan visual penuh dengan mockup, pembaca layar, IME.
- Sel CSV berisi CR tunggal yang diedit lewat textarea (dugaan berubah menjadi LF).
- Suite Python dan Vitest penuh.
- Jaringan: klik hyperlink, menyimpan sesudah edit, `.pptx`, `.csv`, modal chat, sumber luar selain gambar dan hyperlink, lalu lintas backend Python (tidak lewat proxy).
