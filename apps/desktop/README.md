# apps/desktop

Shell Electron untuk Works. Satu proses utama yang:

1. menyalakan backend FastAPI lokal (`services/agent`) di port acak `127.0.0.1` dengan **token sesi acak** per proses, lalu menunggu `/health`;
2. memuat UI statis (`apps/ui/dist`) lewat protokol `app://works` dengan **CSP ketat** (tanpa `eval`/skrip inline, hanya bicara ke dirinya dan backend lokal);
3. memberi renderer alamat+token lewat preload (`window.works`; renderer tanpa Node, tanpa API key);
4. menaruh ikon di tray (**Open Works / Close window / Quit**): tombol X hanya menyembunyikan jendela, Quit menghentikan semuanya (bertanya dulu bila ada tugas berjalan), autostart Windows opt-in, dan notifikasi OS untuk tugas terjadwal; semua diatur di Settings > Desktop;
5. menahan laptop agar tidak tidur selama akses jarak jauh/Telegram menyala (keep-awake);
6. mematikan backend beserta anak prosesnya saat aplikasi keluar, dan backend keluar sendiri bila Electron mati mendadak (`WORKS_PARENT_PID`).

Rancangan lengkap dan keputusan: [docs/design/8f-desktop.md](../../docs/design/8f-desktop.md).

## Menjalankan (pengembangan)

```bash
cd apps/ui && npm run build          # sekali, atau saat UI berubah
cd apps/desktop && npm start          # butuh Python backend: services/agent/.venv atau WORKS_PYTHON
```

`WORKS_UI_URL=http://127.0.0.1:5173` memuat server Vite (HMR) alih-alih berkas build. `WORKS_DATA_DIR` memindahkan data (`works.db`, `files/`, `backups/`, dan `desktop/` untuk `desktop-settings.json`, `desktop-state.json`, dan log). `WORKS_DEBUG_PORT=9333` membuka port debug CDP (hanya bila tidak terpasang).

## Uji

| Perintah | Isi |
|---|---|
| `npm test` | 17 uji unit (CSP, path statis, pengaturan, state, status startup, template tray, dialog Quit dan batas restart, token/port/lingkungan backend, parser dan watcher notifikasi) |
| `npm run test:e2e` | Menyalakan Electron + backend sungguhan dan memeriksa lewat CDP: jembatan `window.works`, token wajib, CSP, semua halaman tanpa pelanggaran, Python di iframe sandbox dengan inti Pyodide lokal, notifikasi OS, navigasi keluar diblokir, X menyembunyikan ke tray, instance kedua memunculkan jendela, X dengan keep-running mati = Quit dan backend mati, kill paksa Electron tidak meninggalkan backend yatim (14 langkah, termasuk alur akses jarak jauh; tanpa internet; membuka jendela sungguhan sebentar) |
| `npm run test:packaged` | Asap untuk hasil `stage`: backend dijalankan Python yang dibundel, tolak tanpa token/origin asing, mati bersama aplikasi |
| `npm run test:installed` | Instal senyap installer NSIS ke folder sementara, asap dengan PATH tanpa Python/Node, uninstall senyap (butuh `npm run dist` dulu) |

## Memaketkan (portabel, tanpa terminal)

```bash
npm run bundle:python    # runtime CPython + paket dari requirements.lock -> build/python (±140 MB; butuh `uv`)
npm run stage            # -> dist-app/Works/Works.exe (+ resources/{app,ui,agent,python}); zip folder itu untuk dibagikan
```

### Installer (NSIS, per-pengguna, tanpa admin)

```bash
cd apps/ui && npm run build
cd ../desktop && npm run bundle:python && npm run dist   # -> dist-installer/Works-Setup-<versi>.exe (±164 MB)
npm run test:installed
```

Tanpa tanda tangan kode (Windows SmartScreen akan memperingatkan). Uninstall tidak menghapus data pengguna.

## Catatan keamanan

- Rahasia (API key) disimpan oleh **backend** (Fernet, master key di Windows Credential Manager), bukan di Electron; renderer tidak pernah melihatnya. `safeStorage` belum diperlukan.
- Gambar dari web diblokir oleh CSP kecuali pengguna mengizinkannya (Settings > Desktop): tautan gambar dapat menyelundupkan data lewat URL.
- Dokumen sandbox Python (`/python-frame.html`) adalah satu-satunya yang boleh `unsafe-eval` (Pyodide); ia beroigin opak, tanpa akses ke aplikasi atau backend.
- Penangan `app://` harus tetap melayani `/pyodide/` dengan `Access-Control-Allow-Origin: *` dan MIME `application/wasm`.
