# Harness uji pustaka Office (34.19a)

Kode percobaan. **Jangan di-merge.** Hasil uji ada di `docs/design/uji-pustaka-office-34-19a.md` (branch `docs-34-19a-hasil`).

Cara pakai (salin folder ini ke luar repo dulu, agar `npm install` tidak menyentuh `node_modules` repo):

1. `cd app && npm install --ignore-scripts`
2. Contoh berkas: `mkdir samples && node -e "import('./png.mjs').then((m) => m.png(480, 270, 'samples/gambar.png'))"`, lalu `powershell -File make-office.ps1` (butuh Microsoft Office), lalu `node make-extra.mjs <folder-repo>` dan `node check-media.mjs <folder-repo>`.
3. `cd app && npx vite build`, lalu `node gen-cases.mjs` di folder harness.
4. `REPO=<folder-repo> <folder-repo>/node_modules/electron/dist/electron.exe main.mjs cases-view.json view.jsonl` (hapus `ELECTRON_RUN_AS_NODE` bila terpasang).

Parameter kasus: `lib` (`none` | `silurus` | `docx` | `xlsx`), `file`, `mode` (`main` | `worker`), `page`, `theme`, `delim`, `markup`, `regional`, `sheetlimit`, `tight`, `action`.

`lib: docx` diuji di sesi 2, `lib: xlsx` di sesi 3.

## Sesi 2: docx-editor

Jalankan dari folder sementara di luar repo, sama seperti sesi 1.

- Kasus suntingan: `gen-ops.mjs`, `gen-ops2.mjs`, `run-ops.sh`, `steps-*.json`. `cases-ops*.json` dibuat skrip itu.
- Simpan ulang: `cases-docx-save.json`, `cases-docx-edit.json`, lalu `cmp-parts.py` (bagian XML), `word-export.ps1` dan `cmp-pdf.py` (tampilan Word).
- Contoh tambahan: `make-kaya.ps1` (`kaya.docx`), `make-docm.py` (`makro.docm`), `mk-img.mjs` (gambar 249 MP).
- Memori, beku, berkas rusak, tema: `gen-p4.mjs`, `gen-z.mjs`, `cases-dk.json`, `cases-p4b.json`.
- Ukuran: `npx vite build -c vite.size-docx.mjs` dari `app/`.

Sebagian JSON memuat nama contoh yang dibuat skrip di atas. Salinan di repo belum dijalankan ulang dari lokasi repo.

## Sesi 3: react-xlsx

- Contoh: `make-kaya-xlsx.ps1`, `make-sederhana.ps1`, `make-varian.ps1` (butuh Excel).
- Kasus: `cases-x-*.json`, `gen-x-ops.mjs`, `gen-x-ops2.mjs`, `steps-x-ui*.json`.
- Banding: `cmp-xlsx.py` (bagian XML dan sel), `cmp-calc.py` (nilai rumus), `cmp-pdf-xlsx.py`, `excel-check.ps1` (buka di Excel), `dump.py` (isi sel).
- Ukuran: `npx vite build -c vite.size-xlsx.mjs` dari `app/`. CSV: `node csv-test.mjs` dari `app/`.
