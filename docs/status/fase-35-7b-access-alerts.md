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

## Serah terima 2026-12-23: susunan satu halaman (task_2a62b9c512ac)

Keputusan pemilik 2026-12-23: Settings Bot satu halaman panjang, tanpa tab. Bagian Automation (35.6c) nanti menjadi kartu di halaman ini. Bagian "Yang dibuat" dan "Bukti" di atas masih menyebut tab. Sesi berhenti karena 2 kali compact.

### Selesai (WIP ikut di-commit)

- Cabang sudah fast-forward ke `7ef2bb99`; `origin/main` sudah termasuk (saat itu).
- Memory dan History: 5 baris terbaru, "Show all N" / "Show less", fokus keyboard terjaga, tanpa gulir dalam.
- Pencarian Soul/Memory/Notifications/History tanpa Bot terbuka: daftar Bot plus petunjuk memilih. Pencarian ke baris tersembunyi tidak mungkin: baris Memory/History tidak diindeks.
- `StaleNotice` + Retry untuk detail Team, detail Bot, dan History. Daftar Team (`useBotTeams`) belum punya tanda.
- Sebab gagal pertama skrip Electron (terbukti dengan probe): jendela tertutup/terminimize membuat animasi keluar popover Radix tidak selesai, listbox tertinggal. Diperbaiki di skrip dengan `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding`.
- typecheck lulus; lint 0 error; vitest `src/lib src/components/settings src/routes` 1132/1132 (sebelum tes baru); `bot-docs bots-section team-section` 19/19 (dengan tes baru); build lulus.

### Sisa

1. Skrip `apps/desktop/test/35-7b-satu-halaman-interaksi.mjs` BELUM lulus. Run terakhir: 22 cek, gagal "failed refetch shows a notice" lalu berhenti di tombol Retry. Screenshot saat itu memang tanpa tanda. Belum diperiksa: apakah `Network.setBlockedURLs` `*api/bots/<id>` benar memblokir GET detail, dan apakah klik Add mengirim PUT (unit test tanda itu lulus). Run lebih awal juga gagal "timeout CDP Runtime.evaluate" dan "menyambung halaman CDP" saat mesin kehabisan RAM; sebabnya belum dipastikan.
2. Jalankan skrip 3 kali berturut-turut, laporkan hasilnya.
3. Screenshot akhir di `docs/design/screenshots/35-7b-satu-halaman/` (yang ter-commit masih versi lama): terlipat/terbuka terang+gelap 1280, terang 720. Lihat sendiri.
4. Hapus `docs/design/screenshots/35-7b-access-alerts/` dan skrip versi tab `apps/desktop/test/35-7b-access-alerts-interaksi.mjs`.
5. Perbarui `rencana-tim-bot.md`, mockup/`works-design.md` yang menyebut tab Bot, dan isi PR #1078 (keputusan pemilik di atas).
6. Push, kawal `ci-ok` hijau, JANGAN merge, `worker_done`.
