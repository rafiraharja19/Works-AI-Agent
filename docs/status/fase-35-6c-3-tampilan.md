# 35.6c-3: tampilan Memory upkeep dan Look around di halaman Bot

Branch `fase-35-6c-3-tampilan`. **Status: menunggu persetujuan pemilik (PR UI), jangan merge dulu.**

## Selesai

- Dua kartu di halaman Bot, tepat di bawah kartu Memory: **Look around** dan **Memory upkeep** (`apps/ui/src/components/settings/bot-automation.tsx`). Acuan `scrUpkeep` di `mockup-tim-bot-suplemen.html`, K7 sampai K9.
- **Start chat** mengisi composer Bot dengan judul dan rincian saran, tidak mengirim.
- Keadaan: kosong, mati, sedang berjalan, gagal, mati otomatis, pesan server (dijeda atau batas belanja), Bot/Team diarsipkan, remote (hanya baca).
- Tidak ada perubahan backend, skema, atau IPC.

## Temuan saat uji Electron

Bot yang belum pernah mengobrol berpindah ke percakapan setup (35.6e) begitu chat-nya dibuka, sehingga teks di draft terbuang. **Start chat** kini memanggil `POST /api/bots/{id}/kickoff/start` lebih dulu dan mengisi percakapan yang benar-benar terbuka (setup bila baru pertama kali, draft Bot sesudahnya).

Di luar tugas ini: hal yang sama masih berlaku untuk teks yang diketik atau prompt pembuka yang diklik di layar pertama Bot sebelum kickoff selesai.

## Verifikasi

- Vitest `components/settings`, `settings-index`, `design-tokens`: 683 lulus, 0 gagal (sebelum perbaikan Start chat). Sesudahnya `bot-automation.test.tsx`: 9 lulus, 0 gagal.
- `typecheck` bersih, `lint` 0 error (92 warning), `build` berhasil.
- Electron `apps/desktop/test/35-6c-3-tampilan-interaksi.mjs`: 18 lulus, 0 gagal, 0 error konsol. Data sementara; keadaan disuntikkan ke DB sementara; "Look now"/"Tidy now" dipalsukan di `fetch` halaman, tanpa panggilan model.
- Screenshot: `docs/design/screenshots/35-6c-3-tampilan/`.

## Tidak diuji di Electron

Remote dan Bot diarsipkan (hanya Vitest). Batas belanja memakai jalur pesan server yang sama dengan dijeda, hanya "dijeda" yang diuji. Pembaca layar tidak diuji.
