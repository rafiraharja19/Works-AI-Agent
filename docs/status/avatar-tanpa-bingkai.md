# 35.6g — Avatar transparan, bingkai hanya untuk inisial

Status: PR ke `main`, menunggu persetujuan gambar oleh pemilik. **Jangan merge sebelum itu.**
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
- Electron `35-6f-avatar-interaksi.mjs`: 23/24. `bot created` gagal karena skrip menunggu layar pertama bot, sedangkan aplikasi membuka chat setup. Belum dijalankan di `origin/main`. Satu run sebelumnya berhenti karena timeout CDP.

## Gambar

[screenshots/35-6g-avatar/](../design/screenshots/35-6g-avatar/)

## Sisa

- Perbarui cek `bot created` di skrip 35.6f (di luar irisan ini).
