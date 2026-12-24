# Harness uji pustaka Office (34.19a)

Kode percobaan. **Jangan di-merge.** Hasil uji ada di `docs/design/uji-pustaka-office-34-19a.md` (branch `docs-34-19a-hasil`).

Cara pakai (salin folder ini ke luar repo dulu, agar `npm install` tidak menyentuh `node_modules` repo):

1. `cd app && npm install --ignore-scripts`
2. Contoh berkas: `mkdir samples && node -e "import('./png.mjs').then((m) => m.png(480, 270, 'samples/gambar.png'))"`, lalu `powershell -File make-office.ps1` (butuh Microsoft Office), lalu `node make-extra.mjs <folder-repo>` dan `node check-media.mjs <folder-repo>`.
3. `cd app && npx vite build`, lalu `node gen-cases.mjs` di folder harness.
4. `REPO=<folder-repo> <folder-repo>/node_modules/electron/dist/electron.exe main.mjs cases-view.json view.jsonl` (hapus `ELECTRON_RUN_AS_NODE` bila terpasang).

Parameter kasus: `lib` (`none` | `silurus` | `docx` | `xlsx`), `file`, `mode` (`main` | `worker`), `page`, `theme`, `delim`, `markup`, `regional`, `sheetlimit`, `tight`, `action`.

`lib: docx` (`@docx-editor.dev/react`) dan `lib: xlsx` (`@extend-ai/react-xlsx`) sudah bisa dibangun tetapi **belum pernah dijalankan**.
