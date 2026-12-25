# 34.19b: tampilan asli Word, Excel, CSV, PowerPoint (hanya baca)

Status: **sesi 3 berhenti karena 2 kali compact** (2026-12-25). Penampil sudah berjalan di Electron. **Satu cacat masih terbuka (Word lebih dari 200 halaman).** Belum ada screenshot untuk pemilik, belum merge `origin/main`, belum ada PR.

Acuan: `docs/design/rencana-office-asli-edit.md` (§4, §5, §6, §8), `docs/design/mockup-office-asli-edit.html`, `docs/design/uji-pustaka-office-34-19a.md` (§4, §6). Contoh pakai pustaka: branch `uji-34-19a-office`, commit `44040f08`, folder `uji/office-34-19a/` (baca dengan `git show`, jangan merge).

## Selesai di sesi 2

- `lib/office-native.ts` (opsi dan batas bersama, pemisah CSV, penjaga tampilan lama) dan perbaikan `detectDelimiter`.
- `components/office-native-view.tsx`: Excel dan CSV (tab lembar, zoom), Word (jumlah halaman, zoom, batas 200 halaman), PowerPoint (maju/mundur, "Slide N of M", kolom gambar kecil, zoom). Gagal digambar: kembali ke tampilan lama.
- "Copy text" di modal mengurai teks saat diklik; `onTextReady` dihapus.
- Perbedaan dari rancangan: tab `.csv` menampilkan tabel teks selama Find in file terbuka, karena kanvas tidak bisa dicari.
- `regionalFormat` memakai `navigator.language`; tidak ada IPC baru.

## Hasil pemeriksaan sesi 2

- Vitest terfokus (`delimited office file-preview chat-file-preview-panel chat-viewers`, `--maxWorkers=2`): 111 lulus, 0 gagal.
- `npm run typecheck`: lulus. `npm run lint` (`apps/ui`): 0 error, 92 peringatan `react-refresh`.
- `npm run build`: lulus; pustaka `ooxml`, worker, dan WASM menjadi potongan terpisah yang dimuat malas.
- Tes pemisah CSV, `office-native`, dan "Copy text" gagal dulu sebelum perbaikan. Tes komponen Word dan PowerPoint ditulis bersama implementasinya, jadi tidak pernah terlihat gagal.
- Belum diperiksa: perilaku penampil di runtime asli (CSP, worker/WASM, tata letak kanvas, lompat ke slide terakhir), memori dokumen besar, tes desktop, screenshot.

## Selesai di sesi 3

- Cacat diperbaiki: memilih slide terakhir PowerPoint menampilkan "Slide 3 of 4" (laporan gulir menimpa pilihan). Tes gagal dulu; lulus di Electron.
- Perbaikan Word lebih dari 200 halaman (`waitUntilLayoutComplete()` lalu baca ulang `pageCount`): tes unit gagal dulu lalu lulus, **tetapi di Electron belum berhasil** (lihat "Cacat terbuka").
- `MAX_PARSED` (`apps/desktop/src/file-media.mjs`, hanya batas): docx 2 MB (`word/document.xml`), xlsx 20 MB (lembar + teks bersama), pptx 2 MB (slide), dan 32 MB untuk seluruh XML per berkas. **Belum diukur terhadap memori**: memori bebas tidak pernah di atas 2 GB, jadi ini batas konservatif. Tes gagal dulu, lalu 16/16 lulus.
- Skrip `apps/desktop/test/34-19b-tampilan-asli-interaksi.mjs`. Variabel: `FP_OUT`, `OFFICE_SAMPLES`, `FP_ONLY="excel csv"`, `FP_MEASURE` (butuh 2 GB bebas), `FP_LOG`.

## Hasil pemeriksaan sesi 3

- Electron penuh sebelum perbaikan: 64/75.
- Electron bagian `word-panjang csv powerpoint rusak modal` sesudah perbaikan slide dan skrip: 90/91. Satu gagal: `word-panjang`.
- Electron `word-panjang` sesudah `waitUntilLayoutComplete`: 5/6, masih gagal.
- Word, Excel (grafik, pindah lembar, zoom, terang/gelap, 1280/720), CSV, PowerPoint, rusak, modal: lulus. 0 pelanggaran CSP, 0 permintaan keluar, hash berkas asli sama.
- `excel-besar` (50 ribu baris) dan `bom` **belum dijalankan ulang** sesudah batas diubah. Harapan: Excel terbuka, bom ditolak "too large to show".
- `office-native-view.test.tsx` 15/15; `file-preview-media.test.mjs` 16/16.
- Typecheck lulus sesudah perbaikan slide. **Typecheck dan lint belum dijalankan sesudah perbaikan Word** (memori bebas sekitar 530 MB).
- Tes desktop penuh: belum dijalankan.

## Cacat terbuka: Word 474 halaman berhenti di "63 pages"

- Berkas: `D:/Works-AI-Agent/_tmp-uji-office-34-19a/samples/raksasa.docx` (hanya baca). Sesudah 90 detik tetap "63 pages"; pesan lebih dari 200 halaman tidak muncul, jadi batas 200 halaman tidak berlaku untuk berkas ini.
- Sebab belum diketahui. Di `dist/document-*.js`, `waitUntilLayoutComplete` hanya menunggu `_layoutCompletion` bila ada, dan `pageCount` di mode worker dibaca dari `_meta.pageCount`.
- Langkah berikut: log `onLayoutPartial`, `onLayoutComplete`, `onLayoutProgress`, dan `layoutComplete` sesudah `load()` di Electron (`FP_LOG=1 FP_ONLY="word-panjang"`, build dulu). Percobaan ini sempat disiapkan tetapi dihentikan sebelum ada hasil; sumber sudah dikembalikan. `apps/ui/dist` mungkin memuat log `DBG`, jadi build ulang.
- Bila tata letak bertahap memang berhenti di jendela tersembunyi, pertimbangkan `onLayoutPartial`/`totalUnits` atau cara lain; rancangan memakai mode worker supaya UI tidak beku.

## Catatan lingkungan

- Biner Electron sudah dipasang di worktree ini (`node node_modules/electron/install.js`).
- `services/agent/.venv` masih junction. Jangan pasang paket Python lewat sana.
- Backend bisa lambat mulai saat mesin sibuk; skrip menunggu jendela 240 detik.
- Excel sempat membuat renderer mati sekali pada jalan pertama; tidak terulang. Belum didiagnosis, kemungkinan memori.
- Screenshot sementara ada di scratchpad sesi (`run2`–`run5`), bukan di repo. Hasilkan ulang dengan skrip.

## Sisa pekerjaan

1. Perbaiki cacat Word 474 halaman (tes dulu).
2. Jalankan skrip penuh (termasuk `excel-besar` dan `bom`), typecheck, lint.
3. Ukur memori bila bebas di atas 2 GB; bila tidak, batas tetap ditulis belum diukur.
4. Tes desktop. Bandingkan dengan mockup, periksa gambar, screenshot ke `docs/design/screenshots/34-19b/`, dan dua lembar `office-word-ppt.png`, `office-excel-csv.png` (judul bahasa Indonesia, paling besar 1600 x 3000, PIL dari `.venv` dengan `-I`) di `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/`.
5. Merge `origin/main` (lockfile lewat `npm install --package-lock-only`, `@silurus/ooxml` tetap 0.91.2), build, PR, `ci-ok` hijau, **jangan merge**. Catat di PR: selektor skrip lama `34-18b-2-media-interaksi.mjs` sudah usang.
