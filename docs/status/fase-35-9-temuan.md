# Status 35.9: temuan audit C1 sampai C4 🔒

2026-12-26: semua butir selesai, PR dibuka. JANGAN merge.

## Selesai

- C2, C3, C4: `c7df39701`.
- C1 butir 1 sampai 4 (keputusan pemilik di bawah), termasuk migrasi `0092_bot_job_mode.sql` dan dokumen.

## Verifikasi

- Modul backend terkait: 945 tes, 1 gagal (`test_bot_items` mengunci versi terakhir 91); sesudah diperbaiki, modul itu 20 tes OK. Suite penuh belum dijalankan (CI).
- UI tidak diubah.

## Keputusan pemilik C1 (25 Desember 2026)

1. Giliran `scheduler` milik Bot memakai yang paling sempit antara mode jadwal dan mode Bot.
2. Jadwal baru untuk Bot tanpa mode memakai mode Bot; Full access menjadi Auto. Tanpa Bot tetap Manual.
3. Jadwal Bot lama `manual` menjadi `auto` hanya bila mode efektif Bot `auto`. `plan` dan Bot Full access tidak diubah. Idempoten, dengan catatan audit.
4. Jadwal lewat `schedule_manage` tetap berkartu dan kartunya menyebut mode; agen tidak bisa menaikkan mode di atas mode Bot.
5. Selesai: di formulir jadwal, satu kalimat singkat bila mode jadwal lebih longgar daripada mode Bot. Screenshot formulir terang dan gelap.

## Butir 5 (26 Desember 2026)

- Petunjuk mode di formulir jadwal selesai, tes gagal dulu. Screenshot: `docs/design/screenshots/fase-35-9-temuan/` (skrip `apps/desktop/test/35-9-mode-bot-interaksi.mjs`), menunggu persetujuan pemilik.
- "Jadwal baru untuk Bot memulai dengan mode Bot" dipenuhi server (keputusan 2). Formulir tidak punya pemilih Bot, jadi tidak ada perubahan di sana.
- origin/main (termasuk #1165) sudah digabung tanpa konflik.

## Catatan untuk isi PR

- Run jadwal Bot yang kartunya dijawab di kanal lain tetap dibatasi mode jadwal; tool kickoff Bot, papan item, dan profil subagent tidak tersedia di giliran itu.
- Migrasi menandatangani ulang persetujuan envelope yang masih sah.
- Formulir jadwal tidak punya pemilih Bot, jadi jadwal dari formulir tidak pernah milik Bot.
- Side chat untuk C4 tidak diuji tersendiri.
