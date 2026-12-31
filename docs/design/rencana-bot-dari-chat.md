# Rencana: ubah Bot dan Team dari sidebar, panel kanan (38.14)

Dibuat 2026-12-31. Status: **disetujui 2026-12-31, menunggu 38.13b**. Kode produk belum diubah. Mockup acuan: [mockup-bot-dari-chat.html](mockup-bot-dari-chat.html), Skenario 1.

## 1. Keputusan pemilik (2026-12-31)

- Skenario 1: panel kanan seperti Orca. Skenario 2 (jendela di atas chat) tidak dipakai.
- Isi panel memakai baris ringkas **persis seperti mockup Skenario 1**, bukan kartu Settings apa adanya (item 271).
- Irisan 38.14 dikerjakan menurut urutan bagian 5.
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
- Lebar 360 px. Judul "Bot settings · <nama>" atau "Team settings · <nama>", tombol Open in Settings, tombol tutup. Di halaman kecil: tombol kembali ("Back to Bot settings" / "Back to Team settings") dan judul halaman itu. Fokus pindah ke judul saat dibuka, kembali ke baris di sidebar saat panel ditutup.
- Halaman kecil juga ada di alamat (`&panelPage=soul`), sehingga tombol kembali adalah perpindahan router dan melewati penjaga "belum disimpan" yang sama. Sesudah kembali, fokus ke baris yang membuka halaman itu.
- Esc mundur satu lapis: menu, pilihan, dialog, atau editor baris Memory yang terbuka; lalu halaman kecil ke daftar baris; lalu panel ditutup (hanya bila fokus ada di dalam panel).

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

### 3.4 Isi: baris ringkas, penyuntingnya komponen Settings

Akar panel adalah daftar baris "nama dan nilai" seperti mockup. Baris membuka halaman kecil di dalam panel. Isi halaman kecil adalah **komponen Settings yang sama**, diekstrak per bagian di berkas asalnya dan dipakai oleh Settings serta panel. Tidak ada salinan, jadi simpan (`useSaver`, `DraftText`, `ListSetting`), validasi, dan pesan galat (`SaveError`) satu sumber. Settings tampil dan berperilaku seperti sekarang.

Tanda **langsung** berarti kontrolnya ada di akar, tanpa halaman kecil. Berkas tanpa folder ada di `apps/ui/src/components/settings/`.

**Bot** (kepala: foto, nama sebagai `DraftText`, keterangan "Boss of <Team>" atau "<peran> in <Team>", `FullAccessPill` bila Full access)

| Kartu | Baris | Nilai ringkas | Isi halaman kecil | Komponen asal |
|---|---|---|---|---|
| (kepala) | Foto | avatar | baris Photo, Change membuka `AvatarPicker` | `bots-section.tsx` |
| (kepala) | Team | nama Team; Boss: "The Boss stays with its team.", tidak bisa dibuka | Team dan Duplicate to | `bots-section.tsx` |
| Agent | Engine and model | model berlaku, atau "Default routing" | baris model, asal nilai, Reset | `bots-section.tsx` |
| Agent | Permission mode | mode berlaku | baris mode, peringatan, batas Team, Reset | `bots-section.tsx` |
| Agent | Answer style | **langsung** | | `bots-section.tsx` |
| Agent | Folders | "1 folder" / "N folders" | `ListSetting` Folders | `bots-section.tsx`, `team-form.tsx` |
| Agent | Monthly budget | "$N" atau "Team limit" | baris budget, Reset | `bots-section.tsx` |
| Schedule | Look around | On / Off | `LookAroundCard` | `bot-automation.tsx` |
| Schedule | Memory upkeep | jadwalnya, atau "Off" | `UpkeepCard` | `bot-automation.tsx` |
| Schedule | Mark items stale after | pilihan, atau "N hours" | `ItemsCard` | `bot-automation.tsx` |
| Soul and memory | Soul | "Unsaved", "Version N", atau "Empty" | kartu Soul, termasuk dialog konflik | `bot-docs.tsx` |
| Soul and memory | Memory | "N lines" | kartu Memory (`LineRows`) | `bot-docs.tsx`, `line-rows.tsx` |
| Soul and memory | Memory layers | "Works, Team notes" | kartu Memory layers; Open membuka Team notes di panel Team | `bots-section.tsx` |
| Soul and memory | History | "N changes" | kartu History, filter, Restore | `bot-docs.tsx` |
| Access | Tools, Skills, Connectors | "N of M" | `ListSetting` masing-masing, logo connector | `bots-section.tsx`, `team-form.tsx` |
| Notifications | Notifications | "Muted" / "On" | `BotAlerts` | `bot-alerts.tsx` |
| (bawah) | Archive bot | **langsung**; Boss: "The Boss cannot be archived." | | `bots-section.tsx` |

**Team** (kepala: foto, nama sebagai `DraftText`)

| Kartu | Baris | Nilai ringkas | Isi halaman kecil | Komponen asal |
|---|---|---|---|---|
| (kepala) | Foto | avatar | Photo and color: swatch dan Change | `team-section.tsx` |
| (kepala) | Description, Pinned in sidebar | **langsung** | | `team-section.tsx` |
| Bots | tiap Bot, New bot | **langsung** (`BotRows`); Bot membuka panel Bot itu | | `teams-list.tsx` |
| Defaults for bots | Engine and model | model, atau "Default routing" | baris model | `team-section.tsx` |
| Defaults for bots | Answer style | **langsung** | | `team-section.tsx` |
| Defaults for bots | Permission mode | mode | baris mode dan peringatan | `team-section.tsx` |
| Defaults for bots | Folders | "1 folder" / "N folders" | `ListSetting` Folders | `team-section.tsx`, `team-form.tsx` |
| Defaults for bots | Tools, Skills, Connectors | "N of M allowed" (`listCount` yang ada) | `ListSetting` masing-masing | `team-section.tsx`, `team-form.tsx` |
| Budget and notifications | Monthly budget | "$N" atau "No limit" | baris budget | `team-section.tsx` |
| Budget and notifications | Notifications | "Muted" / "On" | Mute, Quiet hours, Default team per kanal | `team-section.tsx` |
| Notes and template | Team notes | "N lines" | `LineRows` | `team-section.tsx`, `line-rows.tsx` |
| Notes and template | Template | "Export" | baris Export | `team-section.tsx` |
| (bawah) | Archive, Delete team | **langsung**, dengan alasan terkunci | | `team-section.tsx` |

Aturan ekstraksi:

- Komponen bagian diekspor dari berkas asalnya. `BotPage` dan `TeamSettings` menyusunnya seperti urutan sekarang.
- `saver` (`useSaver`) dibuat oleh induk (halaman Settings atau halaman panel) dan diteruskan ke bagian, sehingga Settings tetap punya satu keadaan `busy`.
- `BotDocs` dipecah menjadi Soul, Memory, History dengan satu hook bersama. Draf Soul sudah disimpan di luar komponen, jadi tidak hilang saat pindah halaman kecil.
- `ListSetting` mendapat prop `startOpen` agar halaman kecil langsung menampilkan editornya, seperti mockup.
- Nilai yang belum selesai dimuat (Memory, History, Team notes, pilihan akses) tampil "…", bukan angka nol.

Beda dari mockup karena mengikuti kode: galat simpan tampil di dekat nilainya (`SaveError`), bukan spanduk di atas panel; Template hanya punya Export; baris langsung memakai komponen Settings, sehingga keterangan asal nilai ikut tampil; pilihan foto tetap dialog `AvatarPicker`.

Team tidak punya kolom instruksi; yang tampil Description dan Team notes yang sudah ada.

### 3.5 Belum disimpan dan gagal

- Penjaga berlaku saat panel ditutup, Bot atau Team diganti, halaman dipindah, **dan tombol kembali atau Esc di halaman kecil**.
- Penjaga yang ada membandingkan seluruh alamat. Halaman Chat menyelaraskan `?c=` sendiri saat chat aktif berubah, sehingga penjaga harus mengabaikan perubahan yang hanya menyentuh `c`. Tanpa ini, berganti tab chat memunculkan dialog yang tidak perlu.
- Gagal menyimpan: pesan di dekat nilai dan ketikan tetap ada (sudah begitu).
- Gagal memuat: keadaan galat dan coba lagi yang sudah ada (`PaneQuery`, `StaleNotice`).
- Bot atau Team hilang atau diarsipkan selagi panel terbuka: panel ditutup dengan pemberitahuan "That bot is no longer available." atau "That team is no longer available."

## 4. Irisan (satu PR per baris tabel)

Paling banyak sekitar 10 berkas produksi per PR. Menu baris baru diarahkan ke panel di PR terakhir tiap jenis (38.14c3, 38.14d2), sehingga panel setengah jadi tidak pernah sampai ke pemilik; sebelum itu panel diuji lewat alamatnya.

Semua irisan: tes ditulis lebih dulu dan gagal sebelum perbaikan; `npm run typecheck -w @works/ui`, `npm run lint -w @works/ui`, Vitest berkas terdampak (`--maxWorkers=2`), uji Electron nyata terang + gelap dengan screenshot. Teks UI bahasa Inggris. Ukuran: S kecil, M sedang.

| Irisan | Berkas produksi (`apps/ui/src/`) | Selesai bila | Verifikasi | Ukuran |
|---|---|---|---|---|
| **38.14a** Menu baris Bot dan Team | `components/bots/team-row-menu.tsx` (baru, memakai `ui/context-menu.tsx` dan `ui/dropdown-menu.tsx`), `components/bots/team-list.tsx` | Menu terbuka lewat titik tiga, klik kanan, Shift+F10, tekan lama, di sidebar lebar, rail, dan laci; Pin/Unpin ada di menu dan tombol lamanya hilang; klik nama Team membuka daftar Bot, bukan Settings | `team-list.test.tsx`; Electron 1280, 720, rail | M |
| **38.14b** Kerangka panel kanan | `components/bots/entity-panel.tsx` (baru), `routes/chat.tsx`, `components/chat-pane-content.tsx`, `hooks/use-unsaved-prompt.ts`, `components/settings/bot-docs.tsx` | `/chat?panel=…` membuka panel kosong berjudul; menempel ≥ 1280, melayang di bawahnya; rail tersembunyi lalu kembali; Esc dan fokus benar; web remote mengabaikannya; ganti `?c=` tidak memicu dialog. Menu masih membuka Settings | tes route dan penjaga; Electron | M |
| **38.14c1** Bot: kepala, Agent, Access | `components/bots/entity-panel.tsx`, `components/bots/entity-panel-bot.tsx` (baru), `components/settings/bots-section.tsx`, `components/settings/team-form.tsx`, `lib/entity-summary.ts` (baru), `routes/chat.tsx` | Baris dan nilai sesuai §3.4; halaman kecil dengan tombol kembali; fokus kembali ke baris asal; Esc mundur satu lapis; penjaga berlaku pada tombol kembali; Settings tidak berubah; tidak ada luapan mendatar di 360 px | `bots-section.test.tsx` tetap hijau, tes nilai ringkas dan panel; Electron | M |
| **38.14c2** Bot: Soul and memory | `components/bots/entity-panel-bot.tsx`, `components/settings/bot-docs.tsx`, `components/settings/bots-section.tsx`, `lib/entity-summary.ts` | Soul, Memory, Memory layers, History jalan di halaman kecil; draf Soul ditanyakan saat kembali | `bot-docs.test.tsx` tetap hijau, tes panel; Electron | M |
| **38.14c3** Bot: Schedule, Notifications, Archive | `components/bots/entity-panel-bot.tsx`, `components/settings/bot-automation.tsx`, `lib/entity-summary.ts`, `components/bots/team-list.tsx` | "Bot settings" membuka panel; pindah dan arsip Bot bekerja; klik Bot lain mengganti isi; "Open in Settings" membuka halaman Bot yang sama | `bot-automation.test.tsx` dan `bot-alerts.test.tsx` tetap hijau, tes panel; Electron | M |
| **38.14d1** Team: kepala, Bots, Defaults | `components/bots/entity-panel.tsx`, `components/bots/entity-panel-team.tsx` (baru), `components/settings/team-section.tsx`, `lib/entity-summary.ts` | Baris dan nilai sesuai §3.4; Bot di daftar membuka panel Bot itu; Settings tidak berubah | `team-section.test.tsx` tetap hijau, tes panel; Electron | M |
| **38.14d2** Team: budget, notifikasi, catatan, template, arsip | `components/bots/entity-panel-team.tsx`, `components/settings/team-section.tsx`, `lib/entity-summary.ts`, `components/bots/team-list.tsx` | "Team settings" membuka panel; arsip dan hapus bekerja, termasuk penahanan berkas belum disimpan; Open di Memory layers menuju Team notes di panel | `team-section.test.tsx` tetap hijau, tes panel; Electron | M |
| **38.14e** Belum disimpan dan gagal | `components/bots/entity-panel.tsx` | Soul atau daftar yang belum disimpan ditanyakan saat panel ditutup, ganti Bot, pindah halaman, atau tombol kembali; Cancel mempertahankan ketikan; simpan gagal tampil di dekat nilai; Bot/Team yang hilang menutup panel dengan pemberitahuan | tes tiap keadaan (server dipalsukan); Electron | S |

## 5. Urutan gabungan yang paling sedikit bentrok

| Langkah | Irisan | Berkas yang diperebutkan |
|---|---|---|
| 1 | 38.8–38.11 (38.9 sebelum 38.13a) | `bots-section.tsx` (38.10) |
| 2 | 38.13a → 38.13b | `store.ts`, `team-list.tsx` |
| 3 | 38.14a | `team-list.tsx` |
| 4 | 38.13c → 38.13f → 38.13g | `routes/chat.tsx`, `team-list.tsx`, `sidebar-recents.tsx` |
| 5 | 38.14b → 38.14c1 → c2 → c3 → 38.14d1 → d2 → 38.14e | `routes/chat.tsx`, `chat-pane-content.tsx`, `team-list.tsx` |
| 6 | 38.12 | `team-list.tsx`, `bots-section.tsx` |
| 7 | 38.13d (setelah 38.12a2) | `team-section.tsx` |

Kerjakan berurutan, satu worktree pada satu waktu untuk langkah 2–6. 38.13e (posisi gulir) menyentuh `chat-pane-content.tsx`, jadi jangan bersamaan dengan 38.14b.
