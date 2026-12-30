# 35.6h — Empat puluh avatar bergerak

Status: PR ke `main` dibuka dari `avatar-bergerak`; menunggu persetujuan gambar oleh pemilik. Jangan merge sebelum itu.
Rencana: [rencana-avatar-tanpa-bingkai.md §8](../design/rencana-avatar-tanpa-bingkai.md).

## Hasil

- 40 avatar animasi menggantikan 30 templat; 30 id lama dipetakan di `manifest.json` tanpa migrasi. Unggahan pengguna tidak disentuh.
- Folder `apps/ui/src/assets/bot-avatars/`: 121 berkas, 5,11 MB (target sekitar 5 MB), dari `scripts/build-bot-avatars.py`.

## Perubahan setelah persetujuan tampilan

Pemilik menyetujui 40 avatar dengan satu perubahan: di panel samping avatar hanya bergerak saat Bot Working, baris ditunjuk, atau difokuskan lewat keyboard (rencana §8).

## Verifikasi

- Vitest `components/bots` + `tab-meta`: 102 lulus, 0 gagal; tes panel samping dan unggahan gagal dulu sebelum perbaikan. Lint: 0 error, 100 warning. Typecheck dan build UI lulus.
- Python `test_bot_team_drafter` + `test_bot_avatars`: 21/21 (belum diulang setelah perubahan panel; backend tidak berubah).
- Electron `35-6h-avatar-interaksi.mjs` (data sementara): 38/38, 0 error konsol. Satu putaran sebelumnya gagal karena CDP `Runtime.evaluate` timeout di bagian pemilih; ulangannya lulus.
- Tidak dijalankan: `35-6g` dan `35-6f`. Jeda saat jendela tersembunyi hanya diuji di Vitest.

## Performa

CPU dalam persen satu inti, seluruh pohon proses aplikasi, 25 Bot di panel samping, dua putaran dalam satu run. Pembanding: hanya gambar avatar yang dibekukan.

| Keadaan | Putaran 1 | Putaran 2 |
|---|---|---|
| 25 Bot diam (0 animasi avatar terpasang) | 78 | 85 |
| 1 Bot Working | 91 | 104 |
| 1 Bot Working, avatar dibekukan | 91 | 101 |

Satu avatar bergerak tidak terukur bedanya (0 sampai 3 poin). Sebelum perubahan, 25 avatar bergerak menambah sekitar 30–40 poin. Memori privat 380–550 MB, tanpa pola.

Sisa beban saat diam bukan dari avatar: ikon status yang sudah ada (`status-tilt`, `status-beat` untuk menunggu jawaban dan belum dibaca) dan `scroll-fade-out`. Dengan Reduce motion angkanya turun ke sekitar 7. Tidak diubah di irisan ini.

Pemilih (tidak berubah): 161 bergerak, 171 dibekukan; bedanya di dalam derau.

## Gambar

[screenshots/35-6h-avatar/](../design/screenshots/35-6h-avatar/): rekaman `panel-light.webp` dan `panel-dark.webp`; `edges-dark-2x.png` memuat ke-40 gambar diam di latar gelap (dibuat dari berkas, bukan dari aplikasi): tidak ada pinggiran putih.

# 35.6g — Avatar transparan, bingkai hanya untuk inisial

Status: merge, PR #1228.
Rencana: [rencana-avatar-tanpa-bingkai.md](../design/rencana-avatar-tanpa-bingkai.md).

Sebelumnya (2026-12-30): 20 avatar baru, 10 avatar lama tanpa latar, [mockup](../design/mockup-avatar-tanpa-bingkai.html), dan rencana selesai; disetujui pemilik setelah 20 avatar digambar ulang dengan gaya datar.

## Hasil

- 30 avatar templat transparan; `BotAvatar` memiliki bingkai dan isi di enam tempat §2.
- Unggahan transparan ditandai `avatar_meta.cutout`; ringkasan Team kini mengirim `avatar_meta` bot (satu kolom tambahan di `bot_teams.py`, tanpa migrasi).
- Baris Team di sidebar dan rail sekarang menampilkan avatar Team (keputusan koordinator). Sebelumnya baris ini tidak pernah memakai avatar.

## Verifikasi

- Vitest `components/bots` + `tab-meta`: 91 lulus, 0 gagal. Lint: 0 error, 98 warning. Typecheck dan build UI lulus.
- Python `test_bot_avatars` + `test_bots_teams_store`: 21/21.
- Electron `35-6g-avatar-interaksi.mjs`: 29/29.
- Electron `35-6f-avatar-interaksi.mjs`: 24/24. Cek `bot created` juga gagal di `origin/main` (`ec1257e3a`, 23/24): sejak 35.6e (`c9cb51a9a`, #1065) Bot baru membuka chat setup. Skrip kini menunggu chat itu.

## Gambar

[screenshots/35-6g-avatar/](../design/screenshots/35-6g-avatar/)
