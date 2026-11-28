# Status: Fase 25d.5 Pulihkan Google Drive (backend + UI)

- Status: berjalan (uji penuh, uji langsung pemilik, dan bukti Electron belum selesai)
- Diperbarui: 2026-11-28 (worker Orca `orca_session_id:f9143985`)
- Branch / worktree: `fase-25d-5-pulihkan-drive` di `D:\Works-AI-Agent\fase-25d-5-pulihkan-drive`
- Rujukan: ADR `docs/ARCHITECTURE.md` §10 (D-1 Picker loopback di browser sistem, D-2 proxy backend, D-3 kunci dari Settings), `docs/security-model.md`.

## Selesai
- Backend: OAuth loopback PKCE scope `drive.file` (`google_oauth.py`), refresh token terenkripsi di `secret_store` (`drive_refresh_token`), access token hanya di memori; proxy Drive (`google_drive.py`, `routers/google_drive.py`); halaman Picker loopback sekali pakai (`drive_picker.py`: port acak, nonce di header, cek Host/Origin, batas waktu 300 dtk). Tes: `test_google_drive_25d5.py`, `test_route_inventory.py`.
- Electron: `main.mjs` meneruskan URL Picker loopback ke browser sistem.
- UI: klien Picker (`lib/files/google/picker.ts`), `driveSource` dan `driveSink` terdaftar hanya bila Drive terkonfigurasi, status Google dibagi lewat `lib/files/google/status.ts`, tombol Connect di Settings, menu Attach membaca status. Tes: `drive-25d5.test.ts`.
- `eslint.config.js`: logo Google Drive didaftarkan di `COLOR_LITERAL_FILES` (warna merek, sama seperti `provider-logo.tsx`).

## Belum
- Suite backend penuh dan CI dua shard.
- Uji langsung dengan proyek Google Cloud pemilik (port acak dulu; port tetap hanya bila Google menolak port acak).
- Sesi Electron tiga tema dan tangkapan layar di `docs/status/komparasi/bukti/fase-25d-5/`.
- 25d.6 dan 25d.7 bukan bagian irisan ini.

## Cara menjalankan untuk uji langsung (data terpisah, tidak menyentuh `%APPDATA%\Works`)
Dari worktree `D:\Works-AI-Agent\fase-25d-5-pulihkan-drive` (Git Bash). Dependensi root sudah terpasang dan `services/agent/.venv` ada; hanya UI yang perlu dibangun.

```bash
npm run build -w @works/ui
cd apps/desktop
WK="D:\Works-AI-Agent\fase-25d-5-pulihkan-drive"
WORKS_DATA_DIR="$WK\.tmp-works-data" WORKS_PYTHON="$WK\services\agent\.venv\Scripts\python.exe" NO_PROXY=127.0.0.1,localhost npm start
```

Langkah uji: Settings > Models & keys > Google: isi OAuth Desktop client, API key Picker, dan App ID dari proyek Google Cloud sendiri (jangan ditempel ke chat atau repo), tekan Connect dan setujui di browser. Lalu di chat: Attach > Google Drive (Picker terbuka di browser sistem), dan simpan satu berkas ke Drive. Catat galat yang muncul. Port Picker acak; beralih ke port tetap hanya bila Google menolaknya.
