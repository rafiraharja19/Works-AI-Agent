# Status Fase 35.7b: notifikasi per Bot

Cabang `fase-35-7b-access-alerts`. Keputusan pemilik 2026-12-22: irisan ini hanya notifikasi per Bot; *Who can ask* menjadi 35.7c (menunggu ADR). Temuan dan rancangan tamu: [rencana-tim-bot.md](../design/rencana-tim-bot.md) §8.1.

## Yang dibuat

- `bots.notify_prefs` (kolom sudah ada, tanpa migrasi): `muted`, `needs_attention`, `done`, `failed`; kunci lain atau nilai non-boolean ditolak.
- Satu pemeriksaan di `team_runtime.notification_disposition`; pemanggil yang hanya tahu percakapan mengirim `conversation_id`.
- Notifikasi chat di desktop memeriksa setelan Bot. `GET /api/bots/{id}` mengirim `team_silenced`, sehingga bisu dan jam tenang Team kini juga menahan "jawaban selesai" untuk percakapan Bot.
- Halaman Bot di Settings > Teams & bots satu halaman panjang (keputusan pemilik 2026-12-23), kartu "Notifications" di dalamnya.
- Memory dan History: 5 baris terbaru + "Show all"; petunjuk pencarian tanpa Bot terbuka; tanda muat ulang gagal + Retry.

## Bukti

- 2026-12-24: di-merge dengan `origin/main` s.d. #1100 (Settings layar penuh, warna, Full access 31d.2, kartu `PaneCard`). Kartu pertama halaman Bot kini berjudul "Profile".
- Vitest `src/components`/`lib`/`routes` terkait lulus; `test_bot_notify_prefs.py` 6/6; typecheck, lint (0 error), build lulus.
- Skrip: `apps/desktop/test/35-7b-satu-halaman-interaksi.mjs` 36/36 pada kode sesudah merge; gambar dan `hasil.json` di `docs/design/screenshots/35-7b-satu-halaman/`.
- Menunggu persetujuan screenshot dari pemilik sebelum merge.

## Batas yang diketahui

- Percakapan tanpa Bot tidak berubah: notifikasi chat desktop-nya tetap tidak memeriksa bisu Team (perilaku lama).
- Renderer membaca percakapan dan Bot setiap kali hendak memberi notifikasi; bila gagal dibaca, notifikasi tetap dikirim.
- Uji Electron bisa gagal saat mesin kehabisan RAM (timeout CDP, menu Team tidak menutup); ulangi.
