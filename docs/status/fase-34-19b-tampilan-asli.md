# 34.19b: tampilan asli Word, Excel, CSV, PowerPoint (hanya baca)

Status: **serah terima** (2026-12-25). Worker berhenti karena batas 2 kali compact. Belum ada kode sumber yang diubah, belum ada tes, gerbang, build, atau Electron yang dijalankan.

Acuan: `docs/design/rencana-office-asli-edit.md` (§4, §5, §6, §8), `docs/design/mockup-office-asli-edit.html`, `docs/design/uji-pustaka-office-34-19a.md` (§4, §6). Contoh pakai pustaka: branch `uji-34-19a-office`, commit `44040f08`, folder `uji/office-34-19a/` (baca dengan `git show`, jangan merge).

## Sudah selesai

- `node_modules` di akar worktree ternyata junction ke checkout utama. Dengan persetujuan koordinator, tautannya dihapus (`cmd //c rmdir node_modules`). `node_modules` checkout utama diperiksa dan utuh.
- `npm ci` (exit 0), lalu `npm install --save-exact @silurus/ooxml@0.91.2 -w @works/ui`. Berubah: `apps/ui/package.json`, `package-lock.json`.
- API `@silurus/ooxml` 0.91.2 dipelajari dari `dist/types`.

## Catatan lingkungan

- `node_modules/electron/dist/electron.exe` belum ada. Jalankan `node node_modules/electron/install.js` sebelum Electron.
- `npm ci` memperingatkan skrip pasang yang belum diizinkan (`esbuild`, `electron-winstaller`, `node-pty`). Pengaruhnya pada build belum diperiksa.
- `services/agent/.venv` masih junction. Jangan pasang paket Python lewat sana.
- `orca.yaml` (`sharedDirectories`) membuat junction `node_modules` saat setup worktree.

## Rancangan (belum ditulis)

- `apps/ui/src/lib/office-native.ts`: impor dinamis per format (`@silurus/ooxml/docx`, `/xlsx`, `/pptx`), `chartEx` juga dinamis. Opsi bersama: `resourceLimits` 32 MiB per entri dan 96 MiB total; `xlsxWorksheetLimits` maxRows 200000, maxCells 2000000, maxOwnedUtf8Bytes 134217728, maxJsonBytes 268435456; `regionalFormat`; `enableHyperlinks: false`; `showTrackedChanges`; `comments`. `googleFonts` tidak dinyalakan.
- `regionalFormat`: aplikasi belum membaca lokal di mana pun. Paling sederhana `navigator.language`. Bila harus lokal Windows, tambah `app.getSystemLocale()` lewat preload (`apps/desktop/src/preload.cjs`, tipe `DesktopBridge` di `apps/ui/src/lib/api.ts`).
- Word: `DocxScrollViewer`, selalu `mode: "worker"`, `progressiveLayout: true`. Bila total halaman lebih dari 200: `destroy()`, tampilkan pesan dan tombol buka di aplikasi asli. Ukur memorinya di Electron.
- Excel dan CSV: `XlsxSheetViewer` (canvas), supaya lembar dan zoom ada di bilah bawah kita. CSV: `{format: "delimited-text", delimiter}`.
- PowerPoint: `PptxPresentation.load` lalu `PptxScrollViewer.fromPresentation`; kolom gambar kecil digambar malas (`IntersectionObserver`), disembunyikan di layar sempit.
- Bilah bawah seperti `.obar` di mockup: Word "N pages" + zoom; PowerPoint maju/mundur, "Slide N of M", zoom; Excel tab lembar + zoom; CSV "CSV · comma · UTF-8" + zoom.
- Gagal digambar (load melempar, `partFailures`, `onPartFailure`, `onError`): tampilan sederhana lama + keterangan "Works couldn't draw this document as it looks in Word. This is a simple view." + tombol "Open in Word/Excel/PowerPoint". `ChatOfficePreview` perlu prop baru (misalnya `onOpenApp`): modal memakai `handleOpenExternal`, tab memakai `openWith`.
- Tampilan lama jangan memparse berkas yang XML-nya melebihi `MAX_PARSED` lama (baca ukuran deklarasi dengan `unzipSync` + filter `originalSize`); cukup pesan dan tombol buka.
- Hapus `onTextReady`: "Copy text" di modal menghitung teks saat diklik (impor dinamis `parseOfficePreview` + `officePreviewText`).
- CSV: modal (`kind === "csv"`) dan mode "table" di tab `.csv` memakai tampilan baru; mode "source" tetap; TSV tetap `ChatTablePreview`. Cadangan CSV = tabel lama.
- `detectDelimiter` di `apps/ui/src/lib/delimited.ts` dipakai ulang, tetapi diperbaiki: tentukan dari baris pertama dulu, baru total. Kasus gagal sekarang: `a;b\n1,5;2,5` memilih `,`.

## Sisa pekerjaan

1. Tes dulu (pemisah CSV, batas, kembali ke tampilan lama, berkas rusak). `components/chat-office-preview.test.tsx` dan `components/file-preview/office-theme.test.tsx` perlu meniru pemuat baru agar gagal, supaya tampilan lama yang diuji.
2. Implementasi rancangan di atas dan delapan syarat §6.
3. Ukur ulang batas XML 34.18b-2 di Electron (generator `apps/desktop/test/34-18b-2-media-berkas.py`, pakai python `.venv` dengan `-I`), naikkan `MAX_PARSED` di `apps/desktop/src/file-media.mjs`, sesuaikan `apps/desktop/test/file-preview-media.test.mjs`. Nilai sekarang (docx 2 MB, xlsx 6 MB, pptx 2 MB) menolak Excel 50 ribu baris.
4. Perbarui `docs/design/rencana-office-asli-edit.md`: 34.19e hanya edit CSV dengan tabel sendiri, edit Excel ditunda (keputusan pemilik 2026-12-25).
5. Typecheck, lint, Vitest terfokus (`--maxWorkers=2`), tes desktop, build.
6. Skrip Electron: Word, Excel (grafik, 50 ribu baris), CSV (`00127` tetap), PowerPoint, berkas rusak; terang dan gelap; 1280 dan 720; 0 pelanggaran CSP, 0 permintaan keluar. Screenshot ke `docs/design/screenshots/34-19b/`.
7. PR ke `main`, kawal `ci-ok`, jangan merge; tunggu persetujuan pemilik.
