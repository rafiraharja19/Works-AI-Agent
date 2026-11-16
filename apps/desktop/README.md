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
| `npm run test:ui-sweep -- [--tier quick\|full] [--scope a,b] [--fullscreen] [--shots] [--strict-known] [--list]` | Sapuan tata letak UI di Chromium nyata (Fase 14b.T, K11): menyalakan Electron + backend dengan data seed sementara (`services/agent/scripts/manual/seed_ui_audit.py`), lalu per skenario × lebar × tema × skala memeriksa crash/galat konsol, kolom chat di dalam viewport, uji hit 5 titik pada setiap `[data-hit]`, tinggi area opsi kartu, gulir mendatar, dan catatan a11y dasar. `--tier quick` (≤ 10 menit): lebar 600/720/1024/1280, band 1488–1712 langkah 40, 1920/2400, tema gelap, skala 1. `--tier full`: lebar 600–2400 langkah 40, terang+gelap, skala 1 dan 1,25. Kegagalan yang sudah diketahui dicatat di `test/ui-sweep-known.json` (id, sub-fase penutup); kode keluar 0 bila tidak ada kegagalan baru; `--strict-known` juga gagal bila entri tidak lagi muncul (hapus entri bersama perbaikannya). Laporan JSON di `test/out/` (gitignore). **`--tier kontras` (L8.2, 19e):** alat ukur kontras dari warna yang dirender (terang + gelap, 1280, skala 1; bukan gerbang CI): tiap teks terlihat dibaca `color` dan latar efektifnya, dinormalkan ke sRGB lewat canvas (oklab, color-mix, alfa; latar dikomposisikan dari leluhur), ambang 4,5:1 (3:1 teks besar); temuan masuk laporan JSON dan konsol sebagai ukuran, bukan kegagalan (`SWEEP_KONTRAS_GATE=1` menjadikannya kegagalan `kontras-rendah`). Skenario `kontras-render:alat` menguji alatnya sendiri. Pengecualian tertulis di `ui-sweep-known.json` dengan `kind: "kontras-pengecualian"`, `selector`, dan `reason` wajib. `--probe "<js>"` membuka skenario pertama dan mencetak hasil ekspresi (alat bantu penyelidikan). Butuh `npm run build` di `apps/ui`; layar penuh lewat CDP tidak tersedia di Electron, jadi `--fullscreen` mengukur ukuran jendela nyata (uji manual X: maksimalkan jendela) |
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
