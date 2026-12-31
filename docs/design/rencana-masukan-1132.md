# Rencana masukan 1.13.2: enam perbaikan

Status: **direncanakan, menunggu perintah mulai** (2026-12-31). Dokumen ini tidak mengubah kode produk.

Dasar: permintaan pemilik sesudah memakai 1.13.2, diperiksa terhadap `origin/main` `a2a3eae11`. Nomor baris merujuk ke commit itu.

Permintaan ketujuh (berpindah ke Team dan Bot dari chat) dikerjakan terpisah sebagai mockup dan **menunggu mockup**; tidak direncanakan di sini.

## Ringkasan irisan

| Irisan | Isi | Ukuran | Tanda | Sesi |
|---|---|---|---|---|
| 38.8a | Tanda kecil di baris yang rahasianya tidak terbuka | M | 🔒 | S-h |
| 38.8b | Banner rahasia hanya saat Works tidak bisa menjawab | S | 🔒 | S-h |
| 38.9 | Menutup tab terakhir ikut menutup panel | S | | S-m |
| 38.10 | Nama Bot bisa diganti | S | | S-m |
| 38.11 | Jarak atas di kartu Models dan Get Ollama models | S | | S-m |
| 38.12a | Tombol hapus Bot dan teks dampak yang jujur | M | | S-h |
| 38.12b | General dan Boss General bisa dihapus (backend) | M | 🔒 | S-h |
| 38.12c | Tampilan tanpa General | M | | S-h |
| 38.12d | Pemasangan baru dimulai kosong | M | 🔒 | S-h |

Satu irisan satu PR, paling banyak sekitar 10 berkas produksi. Tes ditulis lebih dulu dan harus gagal sebelum perbaikan. Irisan UI butuh screenshot yang disetujui pemilik sebelum merge.

Urutan wajib: 38.8a sebelum 38.8b; 38.12a → 38.12b → 38.12c → 38.12d. Sisanya bebas.

Tidak boleh berjalan bersamaan (berkas sama):

- `providers-section.tsx`: 38.8a, 38.8b, 38.11.
- `bots-section.tsx`: 38.10, 38.12a, 38.12c.
- `store/bots.py`, `store/bot_teams.py`: 38.12a, 38.12b, 38.12d.
- Pekerjaan navigasi Team dan Bot (mockup, permintaan ketujuh) berpotensi menyentuh `sidebar-recents.tsx` dan `team-list.tsx`: jangan bersamaan dengan 38.12c.

## 1. Banner "Some saved secrets cannot be opened"

### Keadaan sekarang

- Komponen: `apps/ui/src/components/secret-key-warning.tsx`. Dua bentuk: banner tipis (`SecretKeyBanner`) dan kartu lengkap (`SecretKeyWarning`) berisi daftar rahasia, tempat mengisi ulang, "Start with a new key", dan reset notifikasi HP.
- Tampil di tiga tempat: di atas chat (`components/chat-pane-content.tsx:1156`), di halaman penyedia (`components/settings/providers-section.tsx:1021`), dan di pane Models & keys (`providers-section.tsx:1029`). Tidak ada tempat lain.
- Data: `GET /api/secrets` → `master_key` (`services/agent/routers/secrets.py:42`), dihitung `key_status()` di `services/agent/secret_store.py:307-349`, berisi `state` dan daftar `unreadable`.

### Sebab

Banner muncul bila **satu** rahasia apa pun tidak terbuka (mis. token Telegram), tanpa melihat apakah Works masih bisa menjawab.

### Usulan: arti "bekerja"

Banner tampil hanya bila ada rahasia yang tidak terbuka **dan** ketiga hal ini tidak ada satu pun:

1. **Penyedia awan yang siap**: aktif, dan punya minimal satu kunci aktif yang bisa dibuka (dari brankas atau variabel lingkungan). Kunci yang sedang jeda karena batas tetap dihitung. Tidak ada uji jaringan: kunci yang ditolak penyedia tidak terdeteksi di sini (sudah terlihat di status kunci).
2. **Penyedia lokal yang siap**: aktif dan programnya sedang berjalan (`local_runtime.status()`, `services/agent/local_runtime.py:155`). Ollama yang terpasang tetapi mati **tidak** dihitung. Alamat lokal buatan sendiri yang tidak bisa diperiksa dihitung siap, supaya tidak memberi peringatan palsu.
3. **Agen eksternal terpasang**: `external_agents.detect()` melaporkan `installed` (`services/agent/external_agents.py:89`). Sudah login atau belum tidak diperiksa. Mesin CLI lain ditambahkan saat didaftarkan (Fase 37).

`ready` di `GET /api/setup/status` (`services/agent/routers/inbox.py:300-327`) tidak dipakai apa adanya: ia menghitung penyedia lokal walau programnya mati.

Bila banner rahasia tampil, `SetupBanner` (`chat-pane-content.tsx:1155`) disembunyikan supaya hanya ada satu peringatan.

### Rahasia lain yang rusak

Tidak boleh diam-diam. Tanda kecil teks "Cannot be opened. Enter it again." hanya di baris yang bersangkutan: baris penyedia, Telegram dan WhatsApp di Settings › Remote, bagian Google, dan daftar brankas. Aksi pemulihan ("Start with a new key", reset notifikasi HP) tetap harus terjangkau sebagai satu baris kecil di Models & keys. Lihat Keputusan 1.

### 38.8a 🔒: tanda di baris

- **Berkas** (±8): `provider_admin.py` (penanda per penyedia bila nama rahasia tidak bisa dicocokkan di UI), `secret-key-warning.tsx` (hook bersama), `providers-section.tsx`, `remote-section.tsx`, `whatsapp-card.tsx`, `google-section.tsx`, bagian brankas, `docs/api-endpoints.md` bila respons berubah.
- **Selesai bila**: tiap jenis rahasia yang tidak terbuka terlihat di barisnya; baris lain bersih; nilai rahasia tidak pernah ikut dikirim.
- **Verifikasi**: unittest backend untuk penanda; Vitest per bagian; screenshot.

### 38.8b 🔒: aturan banner

- **Berkas** (±6): `routers/secrets.py` (tambah `can_answer` di `GET /api/secrets`), `secret-key-warning.tsx`, `setup-banner.tsx`, `providers-section.tsx`, `services/agent/docs/secrets.md:13`, `docs/api-endpoints.md:487`.
- **Selesai bila**: satu penyedia siap, atau satu agen eksternal terpasang, membuat banner hilang walau ada rahasia rusak; tanpa keduanya banner tampil; Ollama mati tidak menyembunyikannya.
- **Verifikasi**: unittest tabel kasus (awan, lokal hidup, lokal mati, agen, tidak ada); `secret-key-warning.test.tsx`; screenshot dua keadaan.

## 2. Panel satu tab ikut tertutup

### Keadaan sekarang

- `closeTab()` (`apps/ui/src/lib/workspace/model.ts:540-575`) mempertahankan panel walau tabnya habis.
- `closeGroup()` (`model.ts:1115-1127`) sudah bisa menutup panel, dan tidak berbuat apa-apa bila tinggal satu panel.
- Semua penutupan tab lewat `closeWorkspaceTab` (`lib/workspace/store.ts:275`): tombol pada tab, menu konteks, dan pintasan.

### Usulan

Di `closeWorkspaceTab`: bila panel menjadi kosong dan ada panel lain, panggil `closeGroup`. **Panel terakhir tetap ada** dan menampilkan keadaan kosong seperti sekarang. Penjaga berkas belum disimpan tetap berjalan lebih dulu: bila pemilik batal, tab dan panel tidak berubah. Tab Home yang disematkan tidak bisa ditutup, jadi panelnya tidak terpengaruh. Susunan preset menjadi "custom", sama seperti tombol tutup panel.

Tidak termasuk: memindahkan (seret) tab terakhir keluar dari panel.

### 38.9

- **Berkas**: `lib/workspace/store.ts` (dan `model.ts` bila logikanya lebih pas di sana).
- **Selesai bila**: menutup satu-satunya tab di panel menutup panel itu dari tombol, menu, dan pintasan; panel terakhir tidak hilang; batal pada dialog simpan tidak mengubah apa pun.
- **Verifikasi**: Vitest model/store (`--maxWorkers=2`), typecheck, lint; coba di Electron dengan dua panel.

## 3. Nama Bot Boss tidak bisa diganti

### Keadaan sekarang dan sebab

**Hanya UI.** Kartu Profile di `apps/ui/src/components/settings/bots-section.tsx:110-141` tidak punya baris Name, untuk **semua** Bot, bukan hanya Boss. API sudah menerima nama (`routers/bots.py:72`, 1 sampai 80 karakter; `store/bots.py:437` tanpa larangan untuk Boss), dan `BotUpdateInput` di `lib/bot-teams-api.ts:146` sudah punya `name`.

Boss **tidak** dikenali lewat namanya: kode memakai kolom `is_boss`. Yang tetap memakai kata "boss" adalah slug (`bot_teams.py` saat impor), dan slug tidak berubah saat nama diganti.

Catatan: SOUL bawaan memuat kalimat "You are Boss …". Mengganti nama tidak menulis ulang SOUL; teks milik pemilik tidak diubah otomatis, dan bisa disunting di bagian Soul. Mengganti nama Team juga tidak mengganti nama Bossnya.

### 38.10

- **Berkas** (1): `bots-section.tsx`, memakai `DraftText` seperti baris Name Team (`team-section.tsx:214`).
- **Selesai bila**: nama Boss dan Bot lain bisa diganti, bertahan sesudah muat ulang, dan tampil di sidebar; nama kosong ditolak dengan pesan.
- **Verifikasi**: Vitest `bots-section`; screenshot.

## 4 dan 5. Kotak menempel ke tepi atas kartu

### Keadaan sekarang dan sebab

**Satu sebab.** Isi `PaneCard` tidak punya jarak dalam (`apps/ui/src/components/kit.tsx:76-98`); jarak diberikan oleh tiap baris (`ROW_CLASS`). Anak pertama yang bukan baris, dengan jarak bawah saja, menempel ke tepi atas.

- Get Ollama models: peringatan "Ollama is not running" `components/settings/local-model-catalog.tsx:454` (`mx-5 mb-2.5`, tanpa jarak atas). Kotak cari di kartu yang sama (`:469`, `pb-2.5`) juga menempel saat Ollama berjalan.
- Models: kotak "Search models" `components/settings/providers-section.tsx:489` (`px-5 pb-2.5`).

Kartu lain: pencarian pola yang sama hanya menemukan peringatan di `keys-section.tsx` dan `subagents-section.tsx`, dan keduanya berada **di bawah** sebuah baris, jadi tidak terkena. Pemeriksaan visual semua pane tetap dilakukan saat screenshot.

### 38.11

- **Berkas** (2): `local-model-catalog.tsx`, `providers-section.tsx`. Jarak atas ditambahkan di tempat itu saja; aturan global di `PaneCard` tidak dipakai karena ada isi yang memang harus rapat.
- **Selesai bila**: kedua kartu punya jarak atas, baik Ollama hidup maupun mati, tanpa jarak ganda; tampilan katalog di onboarding tidak berubah.
- **Verifikasi**: screenshot sebelum dan sesudah, terang dan gelap.

## 6. Team dan Bot bawaan bisa dihapus

### Keadaan sekarang

| Hal | Di mana |
|---|---|
| Migrasi menanam Team `umum` ("General") dan Bot `boss-umum` ("Boss General") | `store/migrations/0086_bots_teams.sql:174-200` |
| Trigger menolak hapus atau arsip Team bawaan | `0086_bots_teams.sql:41-51` |
| Boss tidak bisa dihapus selama Teamnya aktif | `store/bots.py:430` |
| Boss dibuat ulang tiap aplikasi menyala | `store/bot_teams.py:484`, `main.py:398` |
| Team bawaan atau yang masih punya Bot tidak bisa dihapus | `store/bot_teams.py:607`, `team-section.tsx:167` |
| API hapus Bot ada, **tombolnya tidak ada** (hanya Archive, disembunyikan untuk Boss) | `routers/bots.py:331`, `bots-section.tsx:78,266` |

Team buatan sendiri sudah bisa dihapus bersama Bossnya bila tidak ada Bot lain.

### Yang mengandaikan `umum` selalu ada

`umum` bukan hanya sebuah Team. Ia juga **lingkup semua hal yang tidak punya Team**:

| Bidang | Rujukan |
|---|---|
| Validasi lingkup (gagal `team_not_found` bila barisnya hilang) | `team_runtime.py:34-60` |
| Kanal jarak jauh tanpa pilihan Team | `team_runtime.py:276` |
| Chat baru | `conversations.py:47` |
| Jadwal, webhook, workflow (`team_id` bawaan `'umum'`) | migrasi 0086, `store/jobs.py`, `webhooks.py`, `workflows.py` |
| Memori global dan catatan yang dibaca chat biasa | `agent_memory.py:68-76`, `bot_memory.py:130-200` |
| Notifikasi proaktif, prompt | `proactive.py:261`, `prompt_builder.py:643-688` |
| Tata letak dan label di UI | `lib/workspace/persistence.ts:35`, `lib/bot-teams-api.ts:261-367`, `sidebar-recents.tsx:101`, `create-bot-modal.tsx`, `team-list.tsx`, `cross-team-signals.ts`, `chat-store.ts` |
| Tes | sekitar 34 berkas tes memakai `umum` atau `boss-umum` |

Tidak ada kode produksi yang merujuk `boss-umum` selain migrasi.

### Usulan

**Baris `umum` tetap ada di database sebagai lingkup "tanpa Team", tetapi tidak lagi tampil sebagai Team bila pemilik menghapusnya.** Penandanya sebuah pengaturan aplikasi; tidak perlu kolom baru, dan trigger tidak diubah. Menghapus barisnya sungguh-sungguh akan mengharuskan migrasi skema dan mengubah hampir semua bidang di atas tanpa hasil yang berbeda bagi pemilik.

Boss General dihapus seperti Bot biasa sesudah konfirmasi, dan tidak dibuat ulang saat aplikasi menyala.

**Pengguna lama**: tidak ada yang berubah sampai pemilik menekan hapus.

### Nasib data

Tidak ada penghapusan diam-diam: semua yang hilang disebut di dialog konfirmasi beserta jumlahnya.

| Data | Bot dihapus | Team dihapus |
|---|---|---|
| Chat | Tetap, bisa dibaca; lihat Keputusan 2 | Sama |
| SOUL, memori, dan riwayat revisinya | **Terhapus permanen** (cascade) | Terhapus, termasuk milik **Bot yang diarsipkan** di Team itu |
| Catatan Team | Tidak berubah | **Terhapus permanen** (General: lihat Keputusan 4) |
| Usulan dan item milik Bot atau Team | Terhapus | Terhapus |
| Jadwal, webhook, workflow | Tetap, berhenti dengan alasan (`scope_error`, `team_runtime.py:63`) sampai dipindah | Sama |
| Memori agen dengan lingkup itu | Tetap tersimpan, tidak terbaca lingkup lain | Sama |
| Catatan pemakaian dan notifikasi | Tetap; tampil sebagai "Deleted" | Sama |
| Rute kanal dan anggaran milik Team | Tidak berubah | Ikut hilang bersama Team; kanal kembali ke "tanpa Team" |

Pekerjaan otomatis **tidak** dipindah sendiri ke "tanpa Team", karena izin di sana bisa berbeda dari izin Bot.

### 38.12a: hapus Bot dan teks dampak

- **Isi**: tombol "Delete bot" (selain Boss) dan dialog yang menyebut jumlah chat, jadwal, webhook, dan memori yang terdampak, serta menawarkan Archive. Dialog hapus Team (`team-section.tsx:178`) menyebut catatan dan memori Bot, termasuk yang diarsipkan; teks sekarang tidak menyebutnya.
- **Berkas** (±6): `routers/bots.py` (ringkasan dampak), `store/bots.py`, `lib/bot-teams-api.ts`, `bots-section.tsx`, `team-section.tsx`, `docs/api-endpoints.md`.
- **Selesai bila**: tidak ada hapus tanpa konfirmasi yang menyebut apa yang hilang; chat tetap terbuka; pekerjaan terkait tampil berhenti dengan alasan.
- **Verifikasi**: unittest backend (ringkasan, hapus, pekerjaan berhenti); Vitest dialog; screenshot.

### 38.12b 🔒: backend untuk General dan Boss General

- **Isi**: penanda "General dihapus"; hapus Boss General diizinkan; `ensure_all_team_bosses` melewati General yang ditandai; daftar Team tidak memuatnya; `umum` tetap sah sebagai lingkup.
- **Berkas** (±6): `store/bot_teams.py`, `store/bots.py`, `routers/bot_teams.py`, `routers/bots.py`, `docs/api-endpoints.md`.
- **Periksa dulu**: chat, kanal, dan jadwal tanpa Boss General berjalan di jalur biasa; `dispatch_bot` di lingkup `umum`.
- **Selesai bila**: sesudah hapus dan nyala ulang, General dan Boss General tidak muncul lagi; chat baru, jadwal, webhook, dan kanal tanpa Team tetap berjalan; data lain tidak berubah.
- **Verifikasi**: unittest baru untuk tiap jalur di atas; tes Team dan Bot yang ada.

### 38.12c: tampilan tanpa General

- **Isi**: tombol hapus untuk General dan Boss General; UI berfungsi dengan nol Team dan nol Bot (tanpa Team cadangan `DEFAULT_GENERAL_TEAM`); keadaan kosong dengan ajakan membuat Team.
- **Berkas** (±9): `lib/bot-teams-api.ts`, `sidebar-recents.tsx`, `team-list.tsx`, `create-bot-modal.tsx`, `team-section.tsx`, `bots-section.tsx`, `lib/cross-team-signals.ts`, `bot-first-screen.tsx`, `lib/chat-store.ts`.
- **Selesai bila**: chat lama General tampil di daftar Chats; tidak ada galat atau Team hantu saat daftar kosong.
- **Verifikasi**: Vitest keadaan kosong; typecheck; lint; screenshot.

### 38.12d 🔒: pemasangan baru dimulai kosong

- **Isi**: hanya pada database yang baru dibuat (`version < 1` di `store/migrate.py:101`), sesudah migrasi: hapus Boss General bawaan dan tandai General dihapus. Database lama tidak disentuh. Berkas migrasi lama tidak diubah.
- **Berkas** (±4): `store/migrate.py`, `store/bot_teams.py`, onboarding bila mengandaikan Boss, `docs/`.
- **Tes**: fixture yang butuh General dan Boss memanggil satu helper bersama; perilaku produksi tidak dibedakan saat tes. Banyak berkas tes ikut berubah.
- **Selesai bila**: pemasangan baru menampilkan nol Team dan nol Bot dan bisa langsung chat; naik versi dari 1.13.2 tidak mengubah Team atau Bot.
- **Verifikasi**: unittest database baru vs database lama; suite penuh di CI; uji data dir kosong di Electron.

## Keputusan untuk pemilik

**1. Saat Works masih bisa menjawab, apa yang tampil di Settings untuk rahasia yang rusak?**
- A. Tidak ada kartu kuning. Hanya tanda di baris yang rusak, plus satu baris kecil untuk memulai kunci baru. **(Saran)**
- B. Kartu besar tetap ada di Settings; yang hilang hanya banner di atas chat.

**2. Sebuah Bot dihapus. Chat lama dengan Bot itu bagaimana?**
- A. Bisa dibaca saja, dengan tombol untuk memulai chat baru. **(Saran: paling aman, sesuai perilaku sekarang)**
- B. Bisa dilanjutkan tanpa Bot. Jawabannya tidak lagi memakai sifat dan batasan Bot itu.

**3. Ingatan Bot saat dihapus?**
- A. Terhapus sesudah peringatan yang jelas, dengan pilihan "Archive" sebagai gantinya. **(Saran)**
- B. Works mengunduhkan SOUL dan ingatannya ke berkas dulu, baru menghapus.

**4. Menghapus General: catatan bersamanya bagaimana? (Catatan ini juga dibaca chat biasa.)**
- A. Tetap disimpan dan dipakai chat tanpa Team, dan masih bisa diubah di Settings. **(Saran)**
- B. Ikut terhapus sesudah peringatan.

**5. Boss di Team lain (bukan General) boleh dihapus sendiri?**
- A. Tidak; ia terhapus bersama Teamnya (sudah berlaku sekarang). **(Saran)**
- B. Boleh; Team bisa ada tanpa Boss. Pekerjaannya lebih besar dan perlu irisan tambahan.
