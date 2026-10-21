# Rencana 8f: aplikasi desktop (Electron)

Status dan gerbang tetap di [PLAN.md](../PLAN.md). Dokumen ini hanya rancangan. Keputusan pemilik: 2026-10-21.

## 1. Keputusan
| Topik | Keputusan |
|---|---|
| Tombol penutup | **Close window** = jendela tertutup; tray, backend, dan scheduler tetap jalan. **Quit** = semua proses berhenti. |
| Menu tray | Open Works · Close window · Quit. **Tanpa** "Pause scheduled tasks" (jeda per tugas sudah ada di halaman Tasks). |
| Autostart | Opt-in (bawaan mati), diatur dari GUI Settings > Desktop. |
| Satu instance | Membuka kedua kali memunculkan jendela yang ada, tidak memulai backend kedua. |
| Pengemasan | `electron-builder` (NSIS, per-pengguna, tanpa admin). Hanya Windows. |
| Python | Dibundel sebagai Python embeddable + paket dari `requirements.lock` yang diinstal ke folder resources (bukan PyInstaller: `sqlite-vec` dan `cryptography` memuat berkas native yang rapuh di bundel satu berkas). Spike di awal 8f memastikan ukuran dan waktu mulai. |
| `safeStorage` | Tidak dipakai untuk API key (master key sudah di Windows Credential Manager, lihat `docs/secrets.md`). Disiapkan hanya untuk token bot Telegram di Fase 10. Renderer tetap tidak pernah memegang kunci. |

## 2. Susunan proses
```
Electron main  -- memilih port bebas + token acak per peluncuran
   | spawn (env: WORKS_API_TOKEN, PORT, WORKS_DATA_DIR)
   +- Python backend (127.0.0.1:port)   <- ditunggu lewat GET /health
   +- BrowserWindow (renderer) -- preload --> window.works = { apiBase, token, desktop }
```
- Token dan port **hanya** lewat preload (`contextBridge`); tidak ditulis ke disk. Renderer: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- UI dimuat dari protokol `app://works/` (bukan `file://`), asetnya dari `apps/ui/dist`. Penangan protokol: hanya melayani berkas di dalam `dist`, menolak path keluar, `Access-Control-Allow-Origin: *` hanya untuk `/pyodide/`, MIME `application/wasm` untuk `.wasm`. `app://works` sudah ada di daftar origin backend (`services/agent/config.py`).
- Backend mati bersama Electron: `before-quit` mengirim sinyal berhenti, menunggu sampai 5 dtk, lalu membunuh pohon proses (termasuk server MCP anak). Bila Electron mati mendadak, backend memantau proses induk (pemeriksaan tiap 2 dtk) dan keluar sendiri.
- Backend crash: Electron menampilkan layar "Works stopped. Restart / Show log"; tidak restart otomatis tanpa batas (maks 3 kali dalam 60 dtk).

## 3. CSP ketat (header dari penangan `app://`)
`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' http://127.0.0.1:* https://cdn.jsdelivr.net/pyodide/; worker-src 'self' blob: data:; frame-src 'self' blob: data:; object-src 'none'; base-uri 'none'`.
- Perlu diuji: iframe sandbox Python (origin opak) memuat inti Pyodide dari `app://works/pyodide/` (di browser dev diblokir Chrome; di sini lewat protokol aplikasi); wheel numpy/matplotlib dari CDN lewat berkas lock yang ditulis ulang oleh `scripts/prepare-pyodide.mjs`.
- Navigasi dan jendela baru ditolak (`will-navigate`, `setWindowOpenHandler`); tautan luar dibuka di browser sistem setelah divalidasi `https:`.
- Favicon sumber web kini memanggil Google: diputuskan di 8f (usul: buang, tampilkan inisial domain).

## 4. Tray, jendela, dan penutupan
- Tray icon selalu ada selama proses hidup. Klik kiri = buka/fokus jendela. Menu kanan: **Open Works**, **Close window** (hanya bila jendela terbuka), **Quit**.
- Tombol X jendela: bila "Keep running in the tray" menyala (bawaan) jendela disembunyikan dan, sekali saja, muncul toast "Works is still running in the tray". Bila mati, X sama dengan Quit.
- **Quit**: bila ada tugas `running` (`GET /api/tasks`), dialog "N task(s) are running. Quit anyway?" dengan **Stop tasks and quit** / **Cancel**; lalu tugas dihentikan lewat `/api/tasks/{id}/stop`, backend dimatikan, tray dihapus, keluar.
- Argumen `--hidden`: hanya tray dan backend, tanpa jendela.

## 5. GUI Settings > Desktop (hanya tampil bila `window.works.desktop` ada)
Tab baru di `/settings` (`?section=desktop`), memakai komponen `components/kit.tsx`.

| Kontrol | Bawaan | Efek |
|---|---|---|
| Start Works when I sign in to Windows | mati | `app.setLoginItemSettings({ openAtLogin, args: ["--hidden"] })` |
| Start in the tray, without opening a window | nyala | tanpa `--hidden` bila mati; hanya aktif bila kontrol 1 nyala |
| Keep running in the tray when I close the window | nyala | lihat bagian 4 |
| Desktop notifications + kejadian (finished, failed, needs approval, missed) | nyala; selain *missed* | filter notifikasi OS; tombol **Send a test notification** |
| Baris status "Windows startup entry: on / off / blocked in Task Manager" | dibaca dari OS | dari `getLoginItemSettings()` setiap tab dibuka, jadi saklar tidak berbohong bila pengguna mematikannya di Task Manager |
| **Quit Works** | - | sama dengan menu tray, dengan penjelasan satu baris |

- Pengaturan desktop disimpan proses utama di `desktop-settings.json` (folder data aplikasi), bukan di database backend, karena harus terbaca sebelum backend hidup.
- Preload: `window.works.desktop = { getSettings, setSettings, testNotification, quit }`; semua lewat `ipcRenderer.invoke` dengan daftar kanal tetap dan validasi argumen di proses utama.

## 6. Notifikasi OS
Proses utama berlangganan `GET /api/notifications/stream` (SSE, kanal `desktop`, `Last-Event-ID` = id notifikasi), menampilkan `Notification` Electron sesuai filter; klik membuka `#/tasks?tab=notifications`. Tidak ada notifikasi ganda saat langganan tersambung ulang (id terakhir diingat selama proses hidup).

## 7. Urutan kerja (tiap langkah: commit kecil, test, lalu lanjut)
1. **Spike (baca-saja):** pengemasan Python (embeddable vs PyInstaller: ukuran, waktu mulai, `sqlite-vec`, `cryptography`), versi Electron dan `electron-builder`; hasil dicatat di dokumen ini.
2. **Kerangka `apps/desktop`:** main, preload, jendela, penangan `app://`, satu instance; menjalankan backend dev (Python venv), menunggu `/health`, port+token via preload. Uji: UI terhubung tanpa form token.
3. **Siklus hidup proses:** mati bersama, pantau induk di backend, layar crash, Quit dengan dialog tugas. Uji otomatis: tidak ada proses tersisa setelah Quit.
4. **CSP dan Pyodide lokal:** header CSP, CORS `/pyodide/`, MIME wasm, uji Python (stdlib dan numpy) di Electron.
5. **Tray + Close window/Quit + `--hidden` + autostart + GUI Settings > Desktop.**
6. **Notifikasi OS + tombol uji.**
7. **Pengemasan:** Python dibundel, NSIS; uji instalasi bersih di Windows tanpa Python/Node terpasang.
8. **Uji nyata B7 (Docker, bila daemon hidup) dan B8 (beban ringan).**

## 8. Gerbang 8f (bukti)
- Instalasi bersih menjalankan chat tanpa terminal; renderer tidak memegang API key; port+token tidak ada di disk.
- X menutup jendela tetapi backend dan scheduler tetap jalan; Quit menghentikan semuanya (tidak ada `python`/server MCP anak tersisa); mati mendadak tidak meninggalkan backend yatim.
- Tugas terjadwal berjalan dan menampilkan notifikasi OS saat jendela tertutup, setelah login otomatis dengan `--hidden`.
- Saklar autostart sesuai entri Startup di Task Manager; tab Desktop tidak tampil di browser.
- CSP ketat aktif; Python (stdlib + numpy) berjalan di Electron dari inti lokal; navigasi keluar ditolak.
- Satu instance; membuka kedua kali memfokuskan jendela.

## 9. Di luar 8f
Telegram, Tailscale, pairing, dan keep-awake remote (Fase 10); macOS/Linux; pembaruan otomatis aplikasi (belum diputuskan).

## 10. Hasil spike dan penyimpangan dari rencana (dicatat 2026-10-21)
- **Python:** bukan embeddable. `scripts/bundle-python.mjs` menyalin instalasi CPython 3.14 yang dipakai venv backend lalu memasang `requirements.lock` dengan `uv pip install --target Lib/site-packages` (±138 MB, ±40 dtk). Alasan: embeddable tidak membawa `venv`/`ensurepip`/ `pip` dan memerlukan `._pth`; salinan penuh menjalankan `sqlite-vec` dan `cryptography` tanpa penyesuaian. Backend mulai sehat dalam ±5 dtk di mesin ini. Kekurangan: versi Python mengikuti mesin build.
- **Installer:** `electron-builder` 26 (`electron-builder.yml`, `npm run dist`): NSIS satu klik, per-pengguna, tanpa admin, `signAndEditExecutable: false` (tanpa tanda tangan kode, tanpa unduhan winCodeSign), data pengguna tidak dihapus saat uninstall. Versi Electron dipin ke 44.9.2 (electron-builder menolak rentang). Hasil ±164 MB. Uji `npm run test:installed`: instal senyap (`/S /D=`) ke folder sementara, jalankan dengan PATH hanya `System32`, backend memakai Python bundel, uninstall senyap menghapus aplikasi.
- **Backend yatim:** `services/agent/parent_watch.py` (env `WORKS_PARENT_PID`). Uji e2e mematikan Electron dengan `TerminateProcess` tanpa `taskkill /T`; backend keluar sendiri ≤ 15 dtk. Di Windows pemeriksaan hidup memakai `OpenProcess`/`WaitForSingleObject` (`os.kill(pid, 0)` justru membunuh proses).
- **Crash backend:** dialog Restart / Show log / Quit (restart dibatasi 3 kali per 60 dtk; tidak ada restart otomatis diam-diam). Tanpa Restart bila batas tercapai.
- **Petunjuk tray:** notifikasi OS satu kali ("Works is still running in the tray") saat X pertama kali; status disimpan di `desktop-state.json`, terpisah dari `desktop-settings.json`.
- **Uji X:** WM_CLOSE dikirim ke jendela Electron sungguhan (bukan `Target.closeTarget`, yang menghancurkan halaman tanpa melewati penangan `close`). Proses uji tidak boleh memakai `windowsHide: true` (jendela pertama Electron ikut tersembunyi).
- **Favicon:** aplikasi desktop tidak meminta favicon ke Google (CSP memblokirnya dan permintaan itu membocorkan domain); inisial domain dipakai.
- **Belum teruji:** login Windows sungguhan dengan `--hidden` (butuh reboot), tampilan visual tray, dialog Quit dengan tugas panjang sungguhan (keputusan dan teks diuji sebagai unit).
