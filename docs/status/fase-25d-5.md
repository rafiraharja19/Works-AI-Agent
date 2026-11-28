# Status: Fase 25d.5 Pulihkan Google Drive (backend + UI)

- Status: siap merge (PR #800, CI `ci-ok` hijau, uji langsung pemilik lulus, bukti Electron tiga tema ada; merge menunggu izin pemilik)
- Diperbarui: 2026-11-28 (worker Orca `orca_session_id:f9143985`)
- Branch / worktree: `fase-25d-5-pulihkan-drive` di `D:\Works-AI-Agent\fase-25d-5-pulihkan-drive`
- Rujukan: ADR `docs/ARCHITECTURE.md` §10 (D-1 Picker loopback di browser sistem, D-2 proxy backend, D-3 kunci dari Settings), `docs/security-model.md`.

## Selesai
- Backend: OAuth loopback PKCE scope `drive.file` (`google_oauth.py`), refresh token terenkripsi di `secret_store` (`drive_refresh_token`), access token hanya di memori; proxy Drive (`google_drive.py`, `routers/google_drive.py`); halaman Picker loopback sekali pakai (`drive_picker.py`: port acak, nonce di header, cek Host/Origin, batas waktu 300 dtk). Tes: `test_google_drive_25d5.py`, `test_route_inventory.py`.
- Electron: `main.mjs` meneruskan URL Picker loopback ke browser sistem.
- UI: klien Picker (`lib/files/google/picker.ts`), `driveSource` dan `driveSink` terdaftar hanya bila Drive terkonfigurasi, status Google dibagi lewat `lib/files/google/status.ts`, tombol Connect di Settings, menu Attach membaca status. Tes: `drive-25d5.test.ts`.
- `eslint.config.js`: logo Google Drive didaftarkan di `COLOR_LITERAL_FILES` (warna merek, sama seperti `provider-logo.tsx`).

## Bukti
- Uji langsung pemilik (2026-11-28, proyek Google Cloud sendiri): Connect, Picker (port acak diterima Google, tanpa port tetap), dan sumber Drive di Attach berfungsi. Pilihan Drive di menu unduhan belum ada: itu 25d.6 (menu simpan di blok kode dipulihkan di sana), bukan bagian irisan ini.
- Electron nyata, tiga tema (`light`, `dark`, `tasku-light`), 1280x800, skrip `apps/desktop/test/25d-5-drive-interaksi.mjs`, 10 cek lulus, hasil di `docs/status/komparasi/bukti/fase-25d-5/`:
  - `settings-google-connected-{light,dark,tasku-light}-1280.png`: Settings > Models & keys > Google, keadaan terhubung.
  - `attach-google-drive-{light,dark,tasku-light}-1280.png`: menu Attach dengan butir Google Drive.
  - Respons `/api/google` disimulasikan dengan nilai samaran (`••••`); tidak ada kunci, token, atau ID klien di gambar, dan skrip memeriksa teks halaman bebas dari pola `GOCSPX`, `AIza`, `googleusercontent`.
  - Dialog Picker tidak ditangkap: ia dibuka di browser sistem (halaman loopback + Google), di luar jendela Electron. Alurnya sudah dibuktikan lewat uji langsung pemilik dan tes backend.

## Tinjauan keamanan (scope `drive.file`)
- Scope OAuth hanya `drive.file`: Works hanya melihat berkas yang dipilih pemilik lewat Picker atau yang dibuatnya sendiri. Tidak ada scope Drive penuh.
- Refresh token terenkripsi di `secret_store` (`drive_refresh_token`); access token hanya di memori backend. Renderer tidak pernah menerima token: Picker mengembalikan metadata saja, dan unduh/unggah lewat proxy backend.
- Tidak ada token atau kunci di `localStorage` (dicek skrip Electron dan `drive-25d5.test.ts`), tidak di log, dan tidak di kolom DB biasa (hanya `secret_store` terenkripsi).
- Halaman Picker loopback sekali pakai: port acak, nonce di header `X-Picker-Nonce` dibandingkan dengan `compare_digest`, cek Host dan Origin, batas waktu 300 dtk. Electron hanya meneruskan URL loopback itu ke browser sistem.

## Belum
- Merge PR #800 (izin pemilik).
- 25d.6 (simpan ke Drive dari unduhan) dan 25d.7 bukan bagian irisan ini.

## Cara menjalankan untuk uji langsung (data terpisah, tidak menyentuh `%APPDATA%\Works`)
Dari worktree `D:\Works-AI-Agent\fase-25d-5-pulihkan-drive` (Git Bash). Dependensi root sudah terpasang dan `services/agent/.venv` ada; hanya UI yang perlu dibangun.

```bash
npm run build -w @works/ui
cd apps/desktop
WK="D:\Works-AI-Agent\fase-25d-5-pulihkan-drive"
WORKS_DATA_DIR="$WK\.tmp-works-data" WORKS_PYTHON="$WK\services\agent\.venv\Scripts\python.exe" NO_PROXY=127.0.0.1,localhost npm start
```

Langkah uji: Settings > Models & keys > Google: isi OAuth Desktop client, API key Picker, dan App ID dari proyek Google Cloud sendiri (jangan ditempel ke chat atau repo), tekan Connect dan setujui di browser. Lalu di chat: Attach > Google Drive (Picker terbuka di browser sistem), dan simpan satu berkas ke Drive. Catat galat yang muncul. Port Picker acak; beralih ke port tetap hanya bila Google menolaknya.
