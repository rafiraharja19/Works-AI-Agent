# 34.19f: audit penutup berkas Office dan CSV

Dasar: `origin/main` `28811bdc4` (sesudah PR #1154). Auditor bukan penulis kode. Tidak ada kode yang diubah. Berkas dan skrip uji hanya di folder sementara dan sudah tidak ada di repo.

## Ringkasan

Dua temuan tinggi, tiga sedang, empat rendah. Di jalur tulis proses utama, tidak ada percobaan yang merusak isi berkas (metadata berkas lain soal, lihat R1). Celahnya ada di sisi halaman (ketikan hilang) dan di pemulihan cadangan (tidak ada tombolnya).

## Temuan

### T1 (tinggi): ketikan di `.docx` selama simpan berjalan hilang tanpa peringatan

- **Tempat:** `apps/ui/src/lib/docx-edit.ts:200` (`await editor.save`) dan `:223`–`:227` (`revision` dicatat **sesudah** serialisasi selesai).
- **Sebab:** pustaka menyerialisasi dokumen bertahap dan melepas kendali tiap 12 ms (`@docx-editor.dev/core`, fungsi `Hz`). Ketikan selama itu tidak dijamin ikut byte, tetapi sudah terhitung di `revision`. Sesudah simpan, `dirty` menjadi `false`.
- **Ulangi:** buka `.docx` besar, Edit, ketik, Ctrl+S, terus mengetik selama simpan berjalan, lalu tutup tab. Tab tertutup tanpa dialog; ketikan terakhir tidak ada di berkas.
- **Bukti:** tes Vitest sementara dengan editor tiruan yang `save()`-nya ditunda dan memanggil `onChange` di tengahnya: `saveEdit` melapor berhasil dan `window.__worksUnsaved()` = 0 (diharapkan lebih dari 0; tes gagal). Belum diulang dengan pustaka asli di Electron, dan lama serialisasi dokumen nyata tidak diukur.
- **Perbaikan terkecil:** catat `const revision = internal.revision` di `write` **sebelum** `editor.save(...)`, teruskan ke `send`. CSV tidak terdampak (serialisasinya seketika).

### T2 (tinggi): cadangan dibuat, tetapi tidak bisa dipulihkan dari aplikasi

- **Tempat:** `apps/ui/src/components/file-preview/file-tab.tsx:687`–`:749` (menu "More actions" tanpa "Previous versions"). Tidak ada kode di `apps/ui/src` yang memanggil `file:versions` atau `file:restore`.
- **Sebab:** 34.19c sengaja tanpa UI; 34.19d dan 34.19e tidak menambahkannya dan tidak mencatat penundaan. `rollback.py` menolak baris `tool='file_save'`, jadi layar pemulihan lain juga tidak bisa.
- **Bertentangan dengan:** rencana §5 (`rencana-office-asli-edit.md:58`) dan mockup (`mockup-office-asli-edit.html:446`, `:448`, serta teks "Versi sebelumnya ada di menu titik tiga").
- **Ulangi:** simpan suntingan dua kali, lalu cari cara mengembalikan isi lama di aplikasi.
- **Akibat:** pengguna yang menimpa berkas (termasuk lewat "Overwrite") hanya punya blob bernama hash di folder data Works, selama 30 hari.
- **Perbaikan terkecil:** butir menu "Previous versions" pada tab `.docx` dan `.csv` dengan daftar dan tombol Restore, memakai IPC yang sudah ada (`versions`, `restore`; keduanya butuh id dari `file:edit`). Perlu persetujuan visual pemilik.

### S1 (sedang): memulai ulang backend membuang suntingan tanpa peringatan

- **Tempat:** `apps/desktop/src/main.mjs:631`–`:640` (`restartBackend` memuat layar splash tanpa memeriksa `__worksUnsaved`), dipakai dialog "The Works agent stopped unexpectedly" (`:568`–`:578`, tombol bawaan **Restart**) dan Settings → "Restart Works" (`desktop-section.tsx:148`; dialognya tidak menyebut perubahan yang belum disimpan). Tombol "Quit" pada dialog crash juga memanggil `quitApp()` langsung.
- **Ulangi:** Edit berkas, ketik, matikan proses backend, pilih Restart.
- **Status:** dari membaca kode; tidak dijalankan di Electron.
- **Perbaikan terkecil:** di `restartBackend` dan pada pilihan Quit di `onBackendCrashed`, pakai pemeriksaan dan `unsavedDialogOptions` yang sama dengan `requestQuit`.

### S2 (sedang): muat ulang jendela membuang suntingan

- **Tempat:** `apps/desktop/src/main.mjs:954` (mengubah "allow remote images" memuat ulang jendela), `apps/ui/src/components/settings/diagnostics-section.tsx:270` dan `:353`, `apps/ui/src/components/route-pages.tsx:22`, `apps/ui/src/routes/__root.tsx:28`. Tidak ada `beforeunload` untuk sesi edit.
- **Ulangi:** Edit, ketik, buka Settings, ubah pilihan gambar jarak jauh.
- **Status:** dari membaca kode. Sudah tercatat sebagian di `fase-34-19d-edit-word.md:45` ("Muat ulang jendela dan penghapusan tim tidak dijaga"); jalur pengaturan gambar belum tercatat.
- **Perbaikan terkecil:** `beforeunload` saat ada suntingan, ditambah penangan `will-prevent-unload` di proses utama yang menampilkan dialog yang sama (dan meloloskan saat `state.quitting`).

### S3 (sedang): menghapus atau mengarsipkan Team meninggalkan suntingan yang tidak bisa dijangkau

- **Tempat:** `apps/ui/src/components/settings/team-section.tsx:173`.
- **Ulangi:** di Team B, Edit berkas dan ketik; hapus Team B di Settings. Tab tidak bisa dibuka lagi, tetapi dialog Quit masih menghitungnya.
- **Status:** dari membaca kode; sudah tercatat sebagai batas di status 34.19d.
- **Perbaikan terkecil:** sebelum `removeTeam`, bila tab Team itu punya suntingan, tolak dengan pesan "Save or discard your file changes first".

### R1 (rendah): menyimpan menghapus izin khusus, atribut Hidden, dan aliran data tambahan

- **Tempat:** `apps/desktop/src/file-save.mjs:133`–`:157` (berkas sementara lalu `rename`).
- **Bukti:** berkas dengan ACL hanya-pengguna (tanpa warisan), atribut Hidden, dan aliran `:note` disimpan lewat `createFilePreview`. Sesudahnya ACL mengikuti folder (beberapa SID tambahan mendapat akses), Hidden hilang, aliran hilang. `Zone.Identifier` dipertahankan.
- **Perbaikan terkecil:** catat sebagai batas; atau ganti `rename` dengan `ReplaceFileW` (butuh kode native, keputusan pemilik).

### R2 (rendah): CSV satu kolom bisa terbaca terpecah sesudah diedit

- **Tempat:** `apps/ui/src/lib/csv-document.ts:127` (hanya mengutip bila berisi pemisah berkas itu).
- **Ulangi:** `name\nann\nbob\n`, ubah `ann` menjadi `x; y; z`, simpan, buka lagi: pemisah terdeteksi `;` dan baris itu menjadi tiga kolom. Byte yang tersimpan sesuai ketikan.
- **Perbaikan terkecil:** kutip juga bila nilai berisi salah satu dari `,` `;` tab `|`.

### R3 (rendah): CSV dengan kutip yang tidak ditutup menelan sel baru

- **Tempat:** `apps/ui/src/lib/csv-document.ts:116`–`:134`.
- **Ulangi:** byte `"0,` (satu sel), isi kolom kedua, simpan, buka lagi: nilai baru berada di dalam sel pertama.
- **Perbaikan terkecil:** berkas dengan kutip tidak ditutup dibuka hanya-baca.

### R4 (rendah): berkas sementara bisa tertinggal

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

**Belum diuji.** Butir 4 tugas ("uji bahwa tidak ada permintaan keluar") belum terpenuhi. Gerbang memori tidak pernah lolos: bacaan terakhir 460 MB bebas (batas 900 MB) dan ada 4 proses `electron.exe` milik pihak lain. Yang ada hanya pembacaan kode: CSP `apps/desktop/src/csp.mjs` (`img-src` tanpa `https:` kecuali `allowRemoteImages`), dan `@docx-editor.dev/core` melewati gambar ber-`TargetMode="External"`. Penanganan sumber luar pada penampil `@silurus/ooxml` tidak diperiksa. Status 34.19b mencatat 0 permintaan keluar untuk sampel biasa (tidak saya ulang).

## Tidak diperiksa

- T1 dengan pustaka asli di Electron; lama serialisasi dokumen nyata.
- S1, S2, S3, R4: tidak dijalankan, hanya dibaca.
- Disk benar-benar penuh (hanya pemetaan `ENOSPC` dibaca); Quit saat simpan berjalan; pembaruan aplikasi terpasang (jalurnya lewat `requestQuit`, dibaca saja).
- Bom zip dan XML besar tidak dijalankan ulang; bergantung pada hasil 34.19b (123/123) dan tes `file-preview-media`.
- Perbandingan visual penuh dengan mockup, pembaca layar, IME.
- Sel CSV berisi CR tunggal yang diedit lewat textarea (dugaan berubah menjadi LF).
- Suite Python dan Vitest penuh.

## Serah terima (batas 2 kali compact tercapai)

Sisa pekerjaan:

1. Uji jaringan di atas. Skrip sudah siap, belum pernah dijalankan, di folder sementara sesi ini (`C:/Users/user/AppData/Local/Temp/claude/131c68fc9bd6be27/e5e7fc72-c188-4f42-b565-8834c8451487/scratchpad/net`): `net.mjs` (proxy perekam, `allowRemoteImages: true`, permintaan kontrol `control-img.invalid`, membuka empat berkas, menekan Edit pada `.docx`, mencetak `OUTBOUND`) dan `samples/ext-{embed,link}.{docx,xlsx}` (gambar luar `https://*.invalid`). Jalankan dari akar worktree, hanya bila memori bebas minimal 900 MB dan tidak ada `electron.exe` lain: `OFFICE_SAMPLES=<net>/samples node <net>/net.mjs`. Hasil yang diharapkan: hanya permintaan kontrol yang keluar. `apps/ui/dist` sudah ada.
2. Buka PR dokumen `audit-34-19f` ke `main`, tunggu `ci-ok`, jangan merge.
