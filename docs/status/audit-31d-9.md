# Audit keamanan akhir mode Full access (31d.9)

HEAD yang diperiksa: `406d63d7` (`origin/main`). Cakupan: 31d.1 (PR #1079), 31d.2 (PR #1096), serta PR #1093 dan #1098 sejauh menyentuh jalur Full access. Hanya memeriksa; tidak ada kode produk yang diubah. Data tiruan dengan `WORKS_DATA_DIR` sementara.

Arti label: **diuji** = dijalankan sendiri, **dibaca** = dari kode, **diduga** = belum dibuktikan.

## Kesimpulan

Belum ditulis; audit masih berjalan.

## Temuan

| No | Tingkat | Label | Ringkas | Perbaikan terkecil |
|---|---|---|---|---|
| F1 | Sedang | backend diuji, tampilan dibaca | Di Web Remote, chat Bot Full access ditampilkan sebagai "Manual" (atau mode tersimpan lain), padahal shell berjalan tanpa kartu. | Lihat butir 2. |
| F2 | Rendah | diuji | `PUT` mode di chat Bot dijawab 200 dan `GET` mengembalikan mode itu, tetapi run tetap Full access, juga run yang sedang berjalan. | Lihat butir 2. |

## Butir 1: siapa bisa menyalakan Full access

Tidak ditemukan jalur yang menyalakan Full access dari luar aplikasi desktop.

| Jalur | Hasil | Label |
|---|---|---|
| UI dan `PUT` mode percakapan | Hanya kanal `desktop` (`work_mode.set_mode`); `web-remote` 403. Pengaturan mode terakhir menolak `full_access`. | diuji (`test_full_access.OwnerOnlyTests`, dijalankan di butir 4) |
| Jadwal | Rute tulis jadwal tidak ada di `remote_access.ALLOWED`. Tool `schedule_manage` tidak bisa membuat jadwal atau mengubah modenya. Jadwal templat Tim dibuat dengan mode bawaan dan berstatus `paused`. | dibaca |
| Tim dan Bot | Buat dan ubah lewat `check_remote_full_access`. Chat Tim tanpa `bot_id` tidak mewarisi Full access Tim: tetap kartu di desktop, Telegram, WhatsApp. | diuji (warisan), dibaca (rute) |
| Impor, templat, draf, usulan Bot | Diturunkan ke `auto` atau ditolak (`routers/bot_teams.py`, `bot_team_drafter.py`, `bot_kickoff.py:41`, `store/bots.py:751`). | dibaca |
| Kartu Rencana | Hanya bisa memilih `manual` atau `auto` (`tools_plan.py:179`). | dibaca |
| Telegram | `/mode full_access` ditolak; `/tim full_access` ditolak; `/tim <nama>` ke Tim bermode Full access hanya mengikat `team_id`, jadi tetap kartu. | dibaca, warisan Tim diuji |
| WhatsApp | `/mode full_access` ditolak; tidak ada perintah lain yang mengubah mode. | dibaca |
| Web Remote | Tidak bisa mengubah mode, Bot, Tim, atau jadwal. `POST /api/conversations` tanpa isi, jadi tidak bisa membuat chat Bot. Bisa **melanjutkan** chat Bot yang sudah Full access, dan itu berjalan tanpa kartu (memang kanal pemilik menurut ADR). Masalahnya ada di tampilan: F1. | diuji |
| Email, webhook | Bot Full access di kanal ini atau percakapan asal ini tetap kartu. | diuji |

Catatan kecil (dibaca, tanpa dampak keamanan): `/mode` di Telegram menampilkan `Full_access` (`telegram_gateway.py`, `current.capitalize()`).
