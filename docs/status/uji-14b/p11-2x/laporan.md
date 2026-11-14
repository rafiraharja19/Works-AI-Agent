# 14b 11.2x: hapus buram bawah kotak kode kartu izin

## Perubahan
- `approval-blocks.tsx`: elemen gradien dan `atEnd`/`onScroll`/`scrollable`/`label` pada `Frame` dihapus. Kotak tetap bisa digulir (maks 128 px). Berlaku untuk blok Command dan Proposed changes.
- `code-view.tsx`: prop `onScroll` dihapus (tidak ada pemakai lagi).
- `apps/desktop/test/p11-2x-buram-kode-interaksi.mjs`: uji Electron baru.

## Hasil
- vitest `question-card` + `code-view`: 5 berkas, 55 tes hijau. typecheck dan eslint berkas yang diubah bersih.
- Electron nyata (`WORKS_DATA_DIR` sementara, DB nyata tidak disentuh), terang + gelap, 1280: kartu izin "Run code" 14 baris; 12/12 pemeriksaan OK: kotak bisa digulir (126/288 px), tanpa elemen ber-`gradient` di posisi atas, tengah, dan bawah. PNG: `p11-2x-{light,dark}-{1-atas,2-tengah,3-bawah}.png`.

## Belum/Tidak dicek
- Blok Proposed changes (diff) tidak difoto; memakai `Frame` yang sama, hanya dicek lewat kode dan vitest.
- Lebar selain 1280 tidak diuji.
- Suite penuh vitest UI tidak dijalankan; hanya berkas terkait.
