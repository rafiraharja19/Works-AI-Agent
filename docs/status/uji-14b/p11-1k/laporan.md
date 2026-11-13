# 11.1k Sweep ulang penuh gerbang (audit saja) — DRAF

- Tanggal: 2026-11-13. Dasar: `origin/main` cf3bce6b (termasuk 11.1e–11.1j, T10, 11.1l/PR 462). Alat: `npm run gerbang:mockup` (Electron nyata, `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh).
- Lebar 1280/1488/1712/1920 × terang/gelap, `--state all`, 11 seksi. Mentah di `D:/Temp/gerbang-p11k` (di luar repo).
- Tidak ada perubahan kode UI, skrip gerbang, atau seed.
- **Status draf:** seksi sudah dinilai = kartu-inline, sidebar-kanal, inbox. Seksi lain menyusul di commit berikutnya.

## Seksi dinilai (draf)

### kartu-inline (9 keadaan, konsol 0 galat)
Dilihat langsung di 1280 terang: `approval`, `approvalFile`, `choice`, `confirm`, `chatDiff`, `answered`, `expired`, `cancelled`.
- B1 gugur, B2 gugur: header + ikon, kotak kode bernomor, "Expires in", 3 opsi ringkas, diff bernomor `+2 −1 lines · Copy`.
- B3 gugur: `confirm` = "Open the PR now?" + Open PR / Not now (sama dengan mockup). `choice` memakai data seed 3 langkah (Bahasa), bukan data mockup.
- B4 gugur: foto elemen sama memuat kolom chat, pil "Works is waiting for your answer", composer.
- K1, K2 gugur (struktur sama). K3 **sengaja**: diff chat dibungkus kartu "Edited 1 file" (keputusan pemilik 11.1h: ikut `activity-stream`).
- Artefak/metode: spanduk "…not connected to an AI provider yet" muncul di Works (seed tanpa provider); judul toolbar terpotong di kiri karena `cropW` 800 memotong tengah elemen `#main` (G6 baru, Kecil, gerbang).

### sidebar-kanal (6 keadaan, konsol 0 galat)
- N1 gugur: label filter utuh (All · Desktop · WhatsApp · Telegram · Email) pada 280 px. S1, S2 gugur (Starred, grup kanal, filter). S3 badge sebagian gugur (pil tint); S4 gugur (titik biru/abu/oranye).
- Beda baru **SB5 (Kecil)**: label nav (New chat/Search/Inbox/Knowledge/Tasks) tampil abu di Works, hitam di mockup. Bilah filter menyentuh tepi kanan (Email rapat). Desktop 26 percakapan terbuka (data seed; mockup 14 + grup lain tertutup).

### inbox (3 keadaan, konsol 0 galat)
- I1 gugur, I2 (UI) gugur: 4 kartu keputusan, judul "Updates · merged from Tasks › Notifications", tanpa Details. I4 gugur: semua tombol netral. N2 gugur: kartu skill punya "Not now"; kartu pertanyaan "Open chat".
- Tetap Kecil: "Add to job permissions" tidak tampil (seed job tanpa amplop); judul "Question in: …" vs "Chat is waiting for you: …" dan "Skill: …" vs "Supervisor suggests…" (N3, judul dari backend); kartu izin job punya "Open chat" (tidak ada di mockup); ikon baris Updates beda.
- Metode: keadaan `done` dan `updates` identik dengan `awal` di kedua sisi (tombol keadaan tidak menggulir); tidak sebanding.
