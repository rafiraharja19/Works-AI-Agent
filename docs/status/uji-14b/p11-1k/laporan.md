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

### settings (30 keadaan, konsol 0 galat)
Dilihat langsung 1280 terang: `appearance-awal`, `notif-awal`, `diag-awal`, `dev-nyala`, `appearance-font-salah`, `notif-tersimpan`.
- T4 (nav terpotong): sama di kedua sisi pada tinggi 600 px, dihapus. Theme aktif Light vs System = data.
- T2 **tetap (Sedang)**: Diagnostics Works punya kartu "Backend status" dan "Capabilities"; "0 providers ready" (data).
- T3 **tetap (Sedang)**: Developer Works punya "Works as an MCP server" (toggle, Address, Token Create/Copy) dan kartu "Tools"; mockup Token bertopeng + Copy, "Saved 18% of input tokens", build "commit … · electron 33" (Works `v1.9.8`).
- T1 **tetap (Kecil)**: `notif-tersimpan` Works = jendela penuh dengan toast hijau "Saved" kiri bawah; mockup pil hitam "Saved" di tengah modal, tanpa chrome sidebar.
- T5 **tetap (Kecil)**: pesan galat `appearance-font-salah` sama teks dan warna; padding vertikal kartu sedikit beda.
- Beda baru **ST6 (Kecil, kemungkinan artefak foto)**: foto elemen `[role=dialog]` di Works berlatar abu di bagian atas (piksel 229,229,234 terang; 58,58,60 gelap) dan cincin fokus pada tombol tutup, sedangkan mockup putih (255; 28,28,30). Foto jendela penuh (`notif-tersimpan`) panel putih. Perlu dilihat langsung di 11.2.

### sidebar (8 keadaan, konsol 0 galat)
- Lebar 280 (keputusan pemilik 11.1f) vs mockup seksi `sidebar` 240 px: **sengaja**. Mockup memakai grup "Today/Previous 7 days"; Works grup kanal + Starred (data seed dan keputusan 11.1f).
- SB1 sebagian gugur (Starred tampil); sisa Kecil: tombol tutup sidebar dan hint "Ctrl K" sengaja (5.1a varian B). SB2 gugur: badge rail lingkaran solid (angka 18 = jumlah Inbox seed, mockup 3, data).
- SB3 **tetap, tidak dapat dinilai (Kecil)**: kartu Environment tertutup bawaan (11.1i), jadi baris folder/Git/"Change…" tidak terlihat di `folder-b`/`folder-b-hover`; foto rail Works tidak lagi memuat padanan keadaan itu.
- SB4: menu `files-c-menu` Works hanya "Jump to message" (artefak dokumen, data seed).
- SB5 (lihat sidebar-kanal) terlihat juga di sini.

### sources (6 keadaan, konsol 0 galat)
- SR1 gugur: semua kartu rail tertutup, hanya Sources terbuka. SR2 gugur: "1 month ago". Keadaan `old` ("Answer 1 of 2") berfungsi.
- SR3 **tetap (Kecil, data)**: tidak ada baris "Worked for … / Searched the web" (seed tanpa `tool_activity`).
- Baru **SR4 (Kecil)**: kartu Environment Works hanya ikon gear, tanpa ringkasan model ("Gemini 2.5 Pro"); kartu "Changes" dan "Background tasks" tidak ada pada data seed (ada di mockup).

### subagen (5 keadaan; 3 Works difoto, 2 `null`, konsol 0 galat)
- SG1 gugur untuk fitur "Waiting for …": kartu "Penulis · Waiting for pe…" tampil dengan Stop (11.1l). Tetap Kecil: label terpotong di rail sempit (`title` penuh); mockup 3 kartu paralel, seed 2 kartu (data).
- `a-violet` ikon `code` violet benar; mockup memakai tabel kontras, tidak sebanding.
- `browser-kontrol`, `browser-jejak-kosong`: Works `null` (browser mati di seed): tidak bisa difoto.

### side-chat (6 keadaan; 5 Works difoto, konsol 0 galat)
- SC1 gugur: pil "Chapters · 2" baris sendiri di atas kolom. Lencana mode "Manual" vs "Ask": **sengaja**.
- SC2 gugur: rail overlay 1024 ringkas (kartu tertutup, mengikuti keputusan `sources`).
- SC3: `bg-b1-menu` struktur menu sama; sebagian item nonaktif = artefak stream tiruan. `bg-b2-sesudah`: `null`.
