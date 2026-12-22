# Status Fase 35.7b: notifikasi per Bot

Cabang `fase-35-7b-access-alerts`. Keputusan pemilik 2026-12-22: irisan ini hanya notifikasi per Bot; *Who can ask* menjadi 35.7c (menunggu ADR). Temuan dan rancangan tamu: [rencana-tim-bot.md](../design/rencana-tim-bot.md) §8.1.

## Yang dibuat

- `bots.notify_prefs` (kolom sudah ada, tanpa migrasi): `muted`, `needs_attention`, `done`, `failed`; kunci lain atau nilai non-boolean ditolak.
- Satu pemeriksaan di `team_runtime.notification_disposition`; pemanggil yang hanya tahu percakapan mengirim `conversation_id`.
- Notifikasi chat di desktop memeriksa setelan Bot. `GET /api/bots/{id}` mengirim `team_silenced`, sehingga bisu dan jam tenang Team kini juga menahan "jawaban selesai" untuk percakapan Bot.
- Tab "Notifications" di Settings > Teams & bots > Bot.

## Bukti

- Skrip: `apps/desktop/test/35-7b-access-alerts-interaksi.mjs`; gambar dan `hasil.json` di `docs/design/screenshots/35-7b-access-alerts/`.
- Menunggu persetujuan screenshot dari pemilik sebelum merge.

## Batas yang diketahui

- Percakapan tanpa Bot tidak berubah: notifikasi chat desktop-nya tetap tidak memeriksa bisu Team (perilaku lama).
- Renderer membaca percakapan dan Bot setiap kali hendak memberi notifikasi; bila gagal dibaca, notifikasi tetap dikirim.
- Uji Electron bisa gagal saat mesin kehabisan RAM (timeout CDP, menu Team tidak menutup); ulangi.
