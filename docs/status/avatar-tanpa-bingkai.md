# 35.6h — Empat puluh avatar bergerak

Status: PR ke `main` dibuka dari `avatar-bergerak`; menunggu persetujuan gambar oleh pemilik. Jangan merge sebelum itu.
Rencana: [rencana-avatar-tanpa-bingkai.md §8](../design/rencana-avatar-tanpa-bingkai.md).

## Hasil

- 40 avatar animasi menggantikan 30 templat; 30 id lama dipetakan di `manifest.json` tanpa migrasi. Unggahan pengguna tidak disentuh.
- Folder `apps/ui/src/assets/bot-avatars/`: 121 berkas, 5,11 MB (target sekitar 5 MB), dari `scripts/build-bot-avatars.py`.

## Verifikasi

- Vitest `components/bots` + `tab-meta`: 98 lulus, 0 gagal. Lint: 0 error, 100 warning. Typecheck dan build UI lulus.
- Python `test_bot_team_drafter` + `test_bot_avatars`: 21/21.
- Electron `35-6h-avatar-interaksi.mjs` (data sementara): 26/26, 0 error konsol.
- Tidak dijalankan: `35-6g` dan `35-6f` (hanya angka 30→40 dan satu id diubah). Jeda saat jendela tersembunyi hanya diuji di Vitest.
- Tes ditulis sebelum komponen, tetapi tidak dijalankan untuk melihatnya gagal lebih dulu.

## Performa

CPU dalam persen satu inti, seluruh pohon proses aplikasi. Memori privat tidak berubah berarti (sekitar 340–470 MB, dengan atau tanpa gerak).

Pembanding adil (hanya gambar avatar yang dibekukan, animasi lain sama):

| Keadaan | Diam | Bergerak |
|---|---|---|
| 25 Bot di panel samping (dua putaran) | 52 / 51 | 81 / 90 |
| Pemilih terbuka, semua ubin berputar (dua putaran, sebelum dibatasi) | 45 / 52 | 99 / 98 |
| Pemilih terbuka, setelah dibatasi (satu putaran) | 156 | 168 |

Angka antar putaran tidak bisa dibandingkan: beban komputer berbeda. Dengan Reduce motion (semua animasi aplikasi berhenti) panel 25 Bot turun ke 7 dari 125.

Panel samping tetap bergerak karena gerak diminta di semua tempat: biayanya sekitar sepertiga satu inti untuk 25 Bot.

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
