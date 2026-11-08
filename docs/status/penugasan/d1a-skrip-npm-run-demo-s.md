# D1a: skrip npm run demo:semua dan pengaman data

- Nama sesi: `d1a-skrip-npm-run-demo-s`
- Id sesi: `local_3eccc458-9d79-4670-bb6c-04449ec5b8af`
- Dimulai: 2026-11-06T06:58:50.270Z
- Cara mulai: own_initiative
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/friendly-jones-625d98`
- PR: [#286](https://github.com/rafiraharja19/Works-AI-Agent/pull/286) (MERGED)
- Aktivitas terakhir: 2026-11-06T07:51:51.370Z
- Diarsipkan: tidak

## Brief

Tugas D1a: buat `apps/desktop/test/demo-semua.mjs` dan skrip `"demo:semua": "node test/demo-semua.mjs"` di `apps/desktop/package.json`. Cabang baru dari `origin/main` (`8346ffe` atau lebih baru), PR ke `main`, berhenti di PR, JANGAN merge.

Perilaku:
1. Jalankan `npm run build` di `apps/ui` lebih dulu (cegah build usang). Catat commit (`git rev-parse --short HEAD`) dan cabang ke log.
2. Folder data tetap `D:\VSCode\Works-demo-data` sebagai `WORKS_DATA_DIR` (bisa ditimpa env `WORKS_DEMO_DIR`). Folder TIDAK dihapus setelah jendela ditutup; run berikutnya memakai ulang data yang ada.
3. `--reset`: kosongkan folder demo lalu isi ulang. Minta konfirmasi di terminal tidak perlu; cukup log jelas.
4. Pengaman: tolak jalan (exit 1, pesan jelas) bila folder data menunjuk ke folder data aplikasi Works nyata (cari cara Electron/backend menentukan folder data bawaan, mis. `%APPDATA%`/userData Works) atau ke dalam repo. Uji pengaman ini.
5. Nyalakan backend + Electron dengan folder data itu (ikuti cara harness `apps/desktop/test/galeri-aktivitas.mjs`/`e2e.mjs`, tapi TANPA memalsukan frame stream dan TANPA menutup jendela). Setelah backend siap, panggil `seedDemo(baseUrl)` dari `./demo-data.mjs`: `export async function seedDemo(baseUrl, { log = console.log } = {})` mengembalikan `{ created, skipped, unsupported }` (dibuat job D1b paralel). Bila `demo-data.mjs` belum ada di cabang, impor secara dinamis dan lewati pengisian dengan peringatan; buat stub sementara HANYA di tes, jangan commit stub ke `demo-data.mjs`.
6. Jendela dibiarkan terbuka; Ctrl+C di terminal atau menutup jendela mengakhiri backend dengan bersih (tanpa proses yatim).
7. Tanpa model palsu; jangan memasukkan kunci API apa pun.

Gerbang: jalankan dua kali (sekali `--reset`), pastikan backend memakai folder demo (log jalur), pengaman menolak folder nyata, dan tidak ada proses tersisa sesudah ditutup. Screenshot jendela demo terang dan gelap ke `docs/status/uji-14b/demo/`. Jangan sentuh DB nyata. Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit. Catatan: CI runner lokal sedang diperbaiki job C1 paralel; bila CI berakhir `cancelled` di langkah post/cache padahal langkah tes `success`, laporkan saja.

## Latar (background)

Works adalah agent desktop pribadi (Electron + React + FastAPI + SQLite lokal). Aplikasi terpasang pemilik masih v1.9.8; main sudah 300+ commit Fase 14b di depan. Pemilik ingin satu perintah yang membuka Works dari main terbaru dengan data contoh tersimpan di folder demo tetap, supaya bisa menavigasi semua fitur dan menandai mana yang tertinggal. Rencana disetujui 2026-11-06. Job ini salah satu dari enam job paralel; D1b menulis modul data contoh, D1c menulis daftar periksa. Merge hanya oleh main chat dengan izin pemilik.

## Pesan lanjutan dari main chat

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.

### 2026-11-06T07:51:07.589Z

Dari main chat: pemilik memilih data demo lewat `seed_ui_audit.py` (diperluas oleh D1b). D1b akan mengekspor `runSeedScript(dataDir, { log })` dari `demo-data.mjs` untuk dijalankan SEBELUM backend menyala, lalu `seedDemo(baseUrl, { log, token })` sesudahnya. Jangan ubah PR 286 sekarang; penyambungan dikerjakan di job D1d sesudah PR 286 dan PR D1b merge. Tidak perlu tindakan, cukup catat.
