# Rencana: ubah Bot dan Team dari sidebar, panel kanan (38.14)

Dibuat 2026-12-31. Status: **direncanakan, menunggu perintah mulai**. Kode produk belum diubah. Mockup acuan: [mockup-bot-dari-chat.html](mockup-bot-dari-chat.html), Skenario 1.

## 1. Keputusan pemilik (2026-12-31)

- Skenario 1: panel kanan seperti Orca. Skenario 2 (jendela di atas chat) tidak dipakai.
- Pintu masuk **hanya dari sidebar**: titik tiga atau klik kanan di baris Bot dan Team.
- Tidak ada baris nama Bot di atas chat.
- Tombol sematkan Team pindah ke menu itu.
- Halaman Settings › Teams & bots tetap ada.

## 2. Keadaan sekarang

| Hal | Sekarang | Berkas di `apps/ui/src/` |
|---|---|---|
| Menu baris Bot dan Team | Tidak ada. Team punya tombol sematkan yang muncul saat hover. | `components/bots/team-list.tsx` |
| Klik baris Team | Membuka Settings, baik di sidebar lebar maupun rail. | `team-list.tsx` (`openTeamSettings`) |
| Pengaturan Bot | `BotPage`, komponen utuh (identitas, izin, Soul, ingatan, automasi, notifikasi, arsip). | `components/settings/bots-section.tsx` |
| Pengaturan Team | `TeamSettings`, fungsi di dalam berkas (belum diekspor). | `components/settings/team-section.tsx` |
| Simpan | Teks disimpan saat blur; daftar dan Soul pakai tombol Save; gagal tampil di dekat nilainya. | `components/settings/team-form.tsx`, `bot-docs.tsx` |
| Penjaga belum disimpan | Menahan **perpindahan halaman router** saja. | `hooks/use-unsaved-prompt.ts`, `bot-docs.tsx` |
| Panel kanan yang sudah ada | Session rail di dalam pane chat: menempel pada jendela ≥ 1280 px, selain itu melayang. | `components/inspector/session-rail.tsx`, `components/chat-pane-content.tsx` |
| Web remote | Tidak ada daftar Team (`/api/bot-teams` tidak diizinkan) dan tidak ada Settings. | `services/agent/remote_access.py`, `routes/settings.tsx` |

## 3. Rancangan

### 3.1 Menu baris (dirancang sekali, dipakai juga oleh 38.13)

| Baris | Butir, urut dari atas |
|---|---|
| Bot | **Chats** (ditambahkan 38.13f) · Bot settings · garis · Customize sidebar… |
| Team | Team settings · Pin / Unpin · garis · Customize sidebar… |

- Butir mengikuti mockup revisi (#1287). "Customize sidebar…" dipertahankan karena klik kanan di baris ini sekarang hanya memberi butir itu (`sidebar-arrange.tsx`).
- Titik tiga tidak menggeser nama atau waktu: ia menutupi waktu (baris Team) atau angka "need you" Boss (baris Bot) selama disorot; di layar sentuh keduanya tampil berdampingan.
- Satu komponen menu, dibuka lewat tiga jalan yang sama isinya: tombol titik tiga, klik kanan, dan Shift+F10 atau tombol Menu.
- Klik nama Team membuka atau menutup daftar Bot-nya, tidak lagi membuka Settings (seperti mockup). Klik Bot tetap seperti rencana [tab per Bot](rencana-tab-per-bot.md).
- Sebelum panel ada (38.14a), "Bot settings" dan "Team settings" membuka halaman Settings.

### 3.2 Panel

- Panel milik halaman Chat, **bukan tab**: tidak masuk susunan tab, tidak ikut split, tidak disimpan setelah aplikasi ditutup. Membukanya tidak mengganti chat atau susunan Bot yang tampil.
- Keadaannya ada di alamat (`/chat?panel=bot:<id>` atau `team:<id>`). Dengan begitu tutup, ganti Bot, dan pindah halaman semuanya melewati penjaga "belum disimpan" yang sudah ada.
- Dibuka dari halaman lain: pindah ke Chat lalu panel terbuka.
- Selagi panel terbuka, klik baris Bot atau Team lain mengganti isi panel ke baris itu.
- Lebar 360 px. Judul "Bot settings · <nama>" atau "Team settings · <nama>", tombol Open in Settings, tombol tutup. Fokus pindah ke judul saat dibuka, kembali ke baris di sidebar saat ditutup. Esc menutup lapisan teratas.

### 3.3 Hubungan dengan yang sudah ada

| Keadaan | Perilaku |
|---|---|
| Session rail | Satu panel kanan pada satu waktu: rail disembunyikan selagi panel terbuka, pilihan rail tidak diubah, dan muncul lagi setelah panel ditutup. |
| Tab workspace, split, side chat | Tidak berubah. Panel berada di luar area tab. |
| Jendela ≥ 1280 px | Panel menempel; area tab menyempit. |
| Jendela < 1280 px, termasuk 720 px | Panel melayang di kanan, di atas chat. Di bawah 900 px sidebar berupa laci: memilih butir menu menutup laci lebih dulu. |
| Sidebar rail 64 px | Tidak ada tempat untuk titik tiga; avatar Team dan Bot memakai klik kanan, Shift+F10, atau tekan lama. Klik avatar Team membuka daftar Bot-nya. |
| Layar sentuh | Titik tiga selalu terlihat (pola `hover:hover` yang sudah dipakai tombol sematkan); tekan lama juga membuka menu. Sasaran sentuh mengikuti aturan yang ada. |
| Web remote | Tidak ada baris Bot atau Team, jadi tidak ada menu. Parameter `panel` diabaikan. |

### 3.4 Isi: dipakai ulang, tidak digandakan

Panel merender `BotPage` dan `TeamSettings` yang sama dengan halaman Settings, dalam satu kolom sempit. Perubahan berikutnya pada Settings (nama Bot di 38.10, hapus Bot di 38.12) otomatis ikut di panel.

**Beda dari mockup, boleh pemilik ubah:** mockup menggambar baris ringkas "nama dan nilai" dengan halaman kecil untuk tiap hal. Rencana ini memakai kartu Settings apa adanya (gulir satu kolom), karena membuat halaman kecil berarti menulis antarmuka kedua untuk pengaturan yang sama. Bila setelah dipakai terasa terlalu panjang, langkah berikutnya adalah membuat kartu panjang (Soul, Memory, History) bisa dilipat di komponen bersama.

Team tidak punya kolom instruksi; yang tampil Description dan Team notes yang sudah ada.

### 3.5 Belum disimpan dan gagal

- Penjaga yang ada membandingkan seluruh alamat. Halaman Chat menyelaraskan `?c=` sendiri saat chat aktif berubah, sehingga penjaga harus mengabaikan perubahan yang hanya menyentuh `c`. Tanpa ini, berganti tab chat memunculkan dialog yang tidak perlu.
- Gagal menyimpan: pesan di dekat nilai dan ketikan tetap ada (sudah begitu).
- Gagal memuat: keadaan galat dan coba lagi yang sudah ada (`PaneQuery`, `StaleNotice`).
- Bot atau Team hilang atau diarsipkan selagi panel terbuka: panel ditutup dengan pemberitahuan "That bot is no longer available." atau "That team is no longer available."

## 4. Irisan (satu PR per irisan)

Semua irisan: tes ditulis lebih dulu dan gagal sebelum perbaikan; `npm run typecheck -w @works/ui`, `npm run lint -w @works/ui`, Vitest berkas terdampak (`--maxWorkers=2`), uji Electron nyata terang + gelap dengan screenshot. Teks UI bahasa Inggris. Ukuran: S kecil, M sedang.

| Irisan | Berkas produksi (`apps/ui/src/`) | Selesai bila | Verifikasi | Ukuran |
|---|---|---|---|---|
| **38.14a** Menu baris Bot dan Team | `components/bots/team-row-menu.tsx` (baru, memakai `ui/context-menu.tsx` dan `ui/dropdown-menu.tsx`), `components/bots/team-list.tsx` | Menu terbuka lewat titik tiga, klik kanan, Shift+F10, tekan lama, di sidebar lebar, rail, dan laci; Pin/Unpin ada di menu dan tombol lamanya hilang; klik nama Team membuka daftar Bot, bukan Settings | `team-list.test.tsx`; Electron 1280, 720, rail | M |
| **38.14b** Kerangka panel kanan | `components/bots/entity-panel.tsx` (baru), `routes/chat.tsx`, `components/chat-pane-content.tsx`, `hooks/use-unsaved-prompt.ts`, `components/settings/bot-docs.tsx` | `/chat?panel=…` membuka panel kosong berjudul; menempel ≥ 1280, melayang di bawahnya; rail tersembunyi lalu kembali; Esc dan fokus benar; web remote mengabaikannya; ganti `?c=` tidak memicu dialog. Menu masih membuka Settings | tes route dan penjaga; Electron | M |
| **38.14c** Isi Bot | `components/bots/entity-panel.tsx`, `components/bots/team-list.tsx`, `components/settings/bots-section.tsx` | "Bot settings" membuka panel dengan `BotPage`; pindah dan arsip Bot bekerja dari panel; klik Bot lain mengganti isi; "Open in Settings" membuka halaman Bot yang sama; tidak ada luapan mendatar di 360 px; Settings tidak berubah | `bots-section.test.tsx` tetap hijau, tes panel; Electron | M |
| **38.14d** Isi Team | `components/bots/entity-panel.tsx`, `components/bots/team-list.tsx`, `components/settings/team-section.tsx` (ekspor `TeamSettings`) | "Team settings" membuka panel; daftar Bot di dalamnya membuka panel Bot itu; arsip dan hapus Team bekerja, termasuk penahanan berkas belum disimpan | `team-section.test.tsx` tetap hijau, tes panel; Electron | S |
| **38.14e** Belum disimpan dan gagal | `components/bots/entity-panel.tsx` | Soul atau daftar yang belum disimpan ditanyakan saat panel ditutup, ganti Bot, atau pindah halaman; Cancel mempertahankan ketikan; simpan gagal tampil di dekat nilai; Bot/Team yang hilang menutup panel dengan pemberitahuan | tes tiap keadaan (server dipalsukan); Electron | S |

## 5. Urutan gabungan yang paling sedikit bentrok

| Langkah | Irisan | Berkas yang diperebutkan |
|---|---|---|
| 1 | 38.8–38.11 (38.9 sebelum 38.13a) | `bots-section.tsx` (38.10) |
| 2 | 38.13a → 38.13b | `store.ts`, `team-list.tsx` |
| 3 | 38.14a | `team-list.tsx` |
| 4 | 38.13c → 38.13f → 38.13g | `routes/chat.tsx`, `team-list.tsx`, `sidebar-recents.tsx` |
| 5 | 38.14b → 38.14c → 38.14d → 38.14e | `routes/chat.tsx`, `chat-pane-content.tsx`, `team-list.tsx` |
| 6 | 38.12 | `team-list.tsx`, `bots-section.tsx` |
| 7 | 38.13d (setelah 38.12a2) | `team-section.tsx` |

Kerjakan berurutan, satu worktree pada satu waktu untuk langkah 2–6. 38.13e (posisi gulir) menyentuh `chat-pane-content.tsx`, jadi jangan bersamaan dengan 38.14b.
