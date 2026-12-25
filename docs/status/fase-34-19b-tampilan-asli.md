# 34.19b: tampilan asli Word, Excel, CSV, PowerPoint (hanya baca)

Status: **sesi 2 selesai** (2026-12-25): kode dan tes butir 1–5 rancangan sudah di-commit dan di-push, rencana 34.19e diperbarui. Belum dijalankan di Electron; belum ada PR. Sisa: sesi 3.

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

## Catatan lingkungan

- `node_modules/electron/dist/electron.exe` belum ada. Jalankan `node node_modules/electron/install.js` sebelum Electron.
- `npm ci` memperingatkan skrip pasang yang belum diizinkan (`esbuild`, `electron-winstaller`, `node-pty`). Build UI tetap lulus.
- `services/agent/.venv` masih junction. Jangan pasang paket Python lewat sana.
- `orca.yaml` (`sharedDirectories`) membuat junction `node_modules` saat setup worktree.

## Sisa pekerjaan (sesi 3)

1. Pasang biner Electron (lihat catatan lingkungan), uji syarat §6 laporan uji pustaka di aplikasi.
2. Ukur ulang batas XML 34.18b-2 di Electron (generator `apps/desktop/test/34-18b-2-media-berkas.py`, pakai python `.venv` dengan `-I`), naikkan `MAX_PARSED` di `apps/desktop/src/file-media.mjs`, sesuaikan `apps/desktop/test/file-preview-media.test.mjs`. Nilai sekarang (docx 2 MB, xlsx 6 MB, pptx 2 MB) menolak Excel 50 ribu baris. Penjaga tampilan lama di `lib/office-native.ts` memakai nilai lama dan sengaja tidak ikut dinaikkan.
3. Skrip Electron: Word (termasuk lebih dari 200 halaman, ukur memori), Excel (grafik, 50 ribu baris), CSV (`00127` tetap), PowerPoint, berkas rusak; terang dan gelap; 1280 dan 720; 0 pelanggaran CSP, 0 permintaan keluar. Screenshot ke `docs/design/screenshots/34-19b/`.
4. Tes desktop, PR ke `main`, kawal `ci-ok`, jangan merge; tunggu persetujuan pemilik.
