# apps/desktop

Shell Electron untuk Works. Satu proses utama yang:

1. menyalakan backend FastAPI lokal (`services/agent`) di port acak `127.0.0.1` dengan **token sesi acak** per proses, lalu menunggu `/health`;
2. memuat UI statis (`apps/ui/dist`) lewat protokol `app://works` dengan **CSP ketat** (tanpa `eval`/skrip inline, hanya bicara ke dirinya dan backend lokal);
3. memberi renderer alamat+token lewat preload (`window.works`; renderer tanpa Node, tanpa API key);
4. menaruh ikon di tray, menjalankan agent di latar saat jendela ditutup, autostart Windows, dan notifikasi OS untuk tugas terjadwal;
5. mematikan backend beserta anak prosesnya saat aplikasi keluar.

## Menjalankan (pengembangan)

```bash
cd apps/ui && npm run build          # sekali, atau saat UI berubah
cd apps/desktop && npm start          # butuh Python backend: services/agent/.venv atau WORKS_PYTHON
```

`WORKS_UI_URL=http://127.0.0.1:5173` memuat server Vite (HMR) alih-alih berkas build. `WORKS_DATA_DIR` memindahkan data (`works.db`, `files/`, `backups/`, dan `desktop/` untuk preferensi + log). `WORKS_DEBUG_PORT=9333` membuka port debug CDP (hanya bila tidak terpasang).

## Uji

| Perintah | Isi |
|---|---|
| `npm test` | 12 uji unit (CSP, path statis, preferensi, token/port/lingkungan backend, parser dan watcher notifikasi) |
| `npm run test:e2e` | Menyalakan Electron + backend sungguhan dan memeriksa lewat CDP: jembatan `window.works`, token wajib, CSP, semua halaman tanpa pelanggaran, Python di iframe sandbox dengan inti Pyodide lokal, notifikasi OS, navigasi keluar diblokir, keluar mematikan backend (11 langkah; tanpa internet) |
| `npm run test:packaged` | Asap untuk hasil `stage`: backend dijalankan Python yang dibundel, tolak tanpa token/origin asing, mati bersama aplikasi |

## Memaketkan (portabel, tanpa terminal)

```bash
npm run bundle:python    # runtime CPython + paket dari requirements.lock -> build/python (±140 MB; butuh `uv`)
npm run stage            # -> dist-app/Works/Works.exe (+ resources/{app,ui,agent,python}); zip folder itu untuk dibagikan
```

Installer (NSIS) dan tanda tangan kode belum dibuat; `stage-app.mjs` menghasilkan tata letak yang sama dengan `electron-builder --dir`, jadi langkah itu dapat ditambahkan tanpa mengubah kode aplikasi.

## Catatan keamanan

- Rahasia (API key) disimpan oleh **backend** (Fernet, master key di Windows Credential Manager), bukan di Electron; renderer tidak pernah melihatnya. `safeStorage` belum diperlukan.
- Gambar dari web diblokir oleh CSP kecuali pengguna mengizinkannya (Settings > App): tautan gambar dapat menyelundupkan data lewat URL.
- Dokumen sandbox Python (`/python-frame.html`) adalah satu-satunya yang boleh `unsafe-eval` (Pyodide); ia beroigin opak, tanpa akses ke aplikasi atau backend.
- Penangan `app://` harus tetap melayani `/pyodide/` dengan `Access-Control-Allow-Origin: *` dan MIME `application/wasm`.
