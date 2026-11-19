# Audit keamanan 22.6-b (henti darurat) — `securitymaxxing:diff`

Target: cabang `claude/fase-22-6b-henti-darurat` terhadap `origin/main` (25 berkas). Konteks dibaca: `remote_access.ALLOWED`, `routers/hooks.py`, `channels`, loop latar di `main.py`, `remote.*allowed`, `tray-menu.mjs`/`main.mjs` (`backendFetch`).

**Verdict: Safe to merge with follow-ups.** Tidak ada celah yang bisa dieksploitasi; satu celah cakupan (F-1) sudah ditutup di cabang ini.

## Temuan

| ID | Tingkat | Temuan | Status |
|---|---|---|---|
| F-1 | Sedang (cakupan, bukan eksploit) | `memory_curator` dan `learning_habits` (loop `_curator_loop`, `_habits_loop` di `main.py`) memanggil model sendiri saat idle, jadi termasuk "belajar latar" (K-14), tetapi tidak dijeda. `learning_turn.schedule` saja tidak cukup. | **Diperbaiki**: `should_run` kedua modul memeriksa `automation_paused()`; tes `BackgroundLoopPauseTests`. |
| F-2 | Rendah (diterima pemilik 2026-11-19) | Gagal-terbuka: baris `ui.automation_paused` rusak/tidak bernilai `true` dibaca "tidak dijeda". Pilihan sengaja (sama dengan `outside_access` di arah sebaliknya tidak berlaku: di sini tertutup = menjalankan otomasi). Galat DB saat membaca membuat satu giliran gagal (jadwal: tick dicoba lagi; webhook 500; kanal: pesan dibuang), bukan menjalankan otomasi. | Diterima; tercatat di tes `test_a_corrupt_stored_value_does_not_pause`. |
| F-3 | Rendah (diterima pemilik 2026-11-19) | Email: saat dijeda, riwayat Gmail tidak dimajukan, sehingga surat lama diproses sekaligus setelah dilanjutkan (instruksi basi dari pengirim sah, hingga ±1 minggu sebelum riwayat kedaluwarsa dan dilewati). Run tetap lewat kartu izin kanal email (tanpa Auto/shell). | Diterima (perilaku yang diminta rencana: "diproses setelah dilanjutkan"). |
| F-4 | Info | `/pause` dan `/resume` hanya sampai ke `automation_pause.command` setelah `remote.telegram_allowed` / `wa_store.number_allowed` lolos; ID tak dikenal, grup, dan chat non-privat dibuang lebih dulu. Tes pengirim asing untuk keduanya. Email tidak punya perintah jeda. | Lolos |
| F-5 | Info | `PUT /api/ui-settings` (satu-satunya jalan jeda dari UI/tray) tidak ada di `remote_access.ALLOWED`, jadi perangkat jauh dan token webhook tidak bisa menjeda atau melanjutkan. Memakai token sesi seperti rute ui-settings lain. | Lolos |
| F-6 | Info | Webhook: 503 `paused` dijawab setelah autentikasi token (token salah tetap 401 sama), sehingga keadaan jeda tidak bocor ke penelepon asing. Pemeriksaan sinkron agar penjaga `hook_busy` tidak berubah (regresi tes ditemukan dan diperbaiki). | Lolos |
| F-7 | Info | `backendFetch` di `main.mjs` kini menggabungkan `init.headers`; `Authorization` tetap terakhir sehingga tidak bisa ditimpa pemanggil. Tidak ada pemanggil lain yang memberi `headers`. | Lolos |
| F-8 | Info | Jeda/lanjut dicatat di `audit_log` (`automation_pause`/`automation_resume`, kanal asal) lewat `record_quietly`; log tidak memuat isi pesan. | Lolos |

## Tidak termasuk (disengaja, K-14)
Tugas yang sudah berjalan tidak dibunuh; "Run now" manual dan tool `run_now` dari chat (digerakkan pemilik) tetap jalan; perintah kanal baca-saja (`/stop`, `/status`) tetap jalan; jawaban atas kartu izin yang sudah menunggu tetap diterima. Notifikasi keluar (`deliver_notifications`) tidak dihentikan.

## Blocking
Tidak ada. **Non-blocking**: F-2 dan F-3 diterima pemilik (2026-11-19); tidak ada tindak lanjut.
