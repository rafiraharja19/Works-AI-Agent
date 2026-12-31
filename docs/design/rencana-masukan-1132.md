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
| 38.12a | Ringkasan dampak hapus Bot dan Team (hanya membaca) | S | | S-h |
| 38.12a2 | Hapus Bot dan Team beserta chatnya, dengan dialog | M | 🔒 | S-h |
| 38.12b | General dan Boss General bisa dihapus (backend) | M | 🔒 | S-h |
| 38.12c | Tampilan tanpa General | M | 🔒 | S-h |
| 38.12d | Pemasangan baru dimulai kosong | M | 🔒 | S-h |

Satu irisan satu PR, paling banyak sekitar 10 berkas produksi. Tes ditulis lebih dulu dan harus gagal sebelum perbaikan. Irisan UI butuh screenshot yang disetujui pemilik sebelum merge.

Urutan wajib: 38.8a sebelum 38.8b; 38.12a → 38.12a2 → 38.12b → 38.12c → 38.12d. Sisanya bebas.

Tidak boleh berjalan bersamaan (berkas sama):

- `providers-section.tsx`: 38.8a, 38.8b, 38.11.
- `bots-section.tsx`: 38.10, 38.12a2, 38.12c.
- `store/bots.py`, `store/bot_teams.py`: 38.12a2, 38.12b, 38.12d.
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

Tidak boleh diam-diam. Tanda kecil teks "Cannot be opened. Enter it again." hanya di baris yang bersangkutan: baris penyedia, Telegram dan WhatsApp di Settings › Remote, bagian Google, dan daftar brankas. Aksi pemulihan ("Start with a new key", reset notifikasi HP) tetap harus terjangkau sebagai satu baris kecil di Models & keys. Tidak ada kartu kuning di Settings (Keputusan 1).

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

### Cara hapus chat sekarang

Diperiksa di `origin/main` `f2a5a8712` (hanya baca).

- **Langsung permanen.** `DELETE /api/conversations/{id}` (`routers/conversations.py:432`) → `chat_data.delete_conversation` (`store/chat_data.py:220`) menjalankan `DELETE FROM conversations`. Tidak ada tempat sampah atau pemulihan per chat; satu-satunya jalan kembali adalah memulihkan backup seluruh database. Arsip chat adalah hal lain dan tidak menghapus.
- **Dialog**: "will be permanently deleted and cannot be undone" (`sidebar-recents.tsx:445`, `chat-archive-dialog.tsx:262`).
- **Chat yang sedang berjalan**: endpoint ini tidak menolak dan tidak menghentikan tugas. UI hanya membatalkan aliran miliknya (`abortRunsForConversation`). "Delete all" memanggil `runs.stop_all()`; hapus pesan menolak dengan 409 (`conversations.py:463`).

| Bagian chat | Sesudah chat dihapus |
|---|---|
| Pesan semua cabang, umpan balik, catatan penjelasan, bab | Terhapus (cascade) |
| Side chat dan antreannya, todo, goal, auto-continue, item Bot, sesi mesin CLI, kartu yang menunggu | Terhapus (cascade) |
| Pencarian pesan | Terhapus (trigger `messages_fts_ad`); teks yang antre ditinjau pembelajaran ikut dibuang (migrasi 0095) |
| Lampiran unggahan | **Tidak ikut saat itu juga**: baris `chat_files` hanya dilepas (`SET NULL`, `store/schema.sql:110`). Isi berkas dibuang saat kedaluwarsa (bawaan 7 hari); nama dan digest tetap tersimpan |
| Berkas buatan chat di data dir (`files/ai-generated/<chat>/`) | Dibuang saat aplikasi menyala berikutnya (`sweep_orphan_blobs`, umur minimal 1 jam) |
| Berkas di folder kerja pengguna | **Tidak disentuh** |
| Checkpoint | Tetap sampai retensinya (undo berkas 30 hari / 2 GB; retry tool 7 hari) |
| Memori agen yang berasal dari chat itu | Baris tetap, tetapi **tidak terbaca lagi** (`bot_memory.py:147`) |
| Catatan pemakaian, audit, notifikasi | Tetap |

### Batas chat yang ikut terhapus (Keputusan 2)

- **Hanya chat dengan `bot_id` milik Bot yang dihapus.** Chat tanpa Bot di lingkup `umum` (termasuk semua chat dari sebelum Fase 35, `bot_id` kosong) **tidak pernah** ikut terhapus saat General dihapus. Chat dengan Boss General punya `bot_id`, jadi ikut terhapus.
- **Menghapus Team**: chat semua Bot yang saat itu ada di Team itu, termasuk Boss dan Bot yang diarsipkan. Pilihannya lewat `bot_id`, bukan `team_id`, jadi chat Bot yang sudah dipindah ke Team lain aman. Bot aktif selain Boss tetap menghalangi hapus Team seperti sekarang.
- **Chat Team tanpa Bot** bisa ada (mis. dari kanal yang diarahkan ke Team): **tidak dihapus** dan `team_id`-nya tidak diubah. 38.12a2 memeriksa apakah chat itu masih bisa dibuka dan dilanjutkan; bila tidak bisa dilanjutkan, tampil hanya-baca dengan alasan.
- **Sedang berjalan** (chat utama atau side chat): **tolak** hapus dengan 409 sebelum apa pun dihapus; pemilik menghentikannya dulu.
- **Jalur**: `chat_data.delete_conversation` yang sudah ada, per chat, dalam satu transaksi bersama hapus Bot. Tidak ada jalur hapus baru; sisa di tabel atas berlaku sama.

### Nasib data

Tidak ada penghapusan diam-diam: semua yang hilang disebut di dialog konfirmasi beserta jumlahnya.

| Data | Bot dihapus | Team dihapus |
|---|---|---|
| Chat milik Bot | 🔒 **Terhapus permanen** | 🔒 **Terhapus permanen**, termasuk milik Bot yang diarsipkan |
| Chat tanpa Bot | Tidak berubah | Tidak berubah |
| SOUL, memori, dan riwayat revisinya | 🔒 **Terhapus permanen** (cascade) | 🔒 Terhapus, termasuk milik Bot yang diarsipkan |
| Catatan Team | Tidak berubah | 🔒 **Terhapus permanen**, termasuk General |
| Usulan dan item milik Bot atau Team | 🔒 Terhapus | 🔒 Terhapus |
| Jadwal, webhook, workflow | Tetap, berhenti dengan alasan (`scope_error`, `team_runtime.py:63`) sampai dipindah | Sama |
| Memori agen dari chat yang terhapus | Tersimpan, tidak terbaca | Sama |
| Berkas di folder kerja pengguna | Tidak disentuh | Tidak disentuh |
| Catatan pemakaian, audit, dan notifikasi | Tetap; tampil sebagai "Deleted" | Sama |
| Rute kanal dan anggaran milik Team | Tidak berubah | Ikut hilang bersama Team; kanal kembali ke "tanpa Team" |

Pekerjaan otomatis **tidak** dipindah sendiri ke "tanpa Team", karena izin di sana bisa berbeda dari izin Bot.

### Dialog hapus dan backup

- Menyebut jumlah **chat** dan **ingatan** yang dihapus, jumlah **jadwal** dan **webhook** yang berhenti, menyatakan permanen, dan menawarkan **Archive** (chat dan ingatan tetap ada).
- Lampiran tidak dijanjikan hilang seketika (lihat tabel di atas).
- **Usulan backup otomatis**: jalurnya sudah ada (`create_backup()`, `routers/backups.py:40`). Panggil sebelum hapus Bot atau Team; bila gagal, tidak ada yang dihapus. Dialog lalu menyebut bahwa salinan tetap ada di backup sampai dibuang retensi, dan memulihkannya mengembalikan **seluruh** database ke saat itu.

### 38.12a: ringkasan dampak

- **Isi**: endpoint baca untuk jumlah chat, ingatan, jadwal, dan webhook per Bot dan per Team (termasuk Bot diarsipkan). Belum mengubah perilaku hapus.
- **Berkas** (±5): `routers/bots.py`, `routers/bot_teams.py`, `store/bots.py`, `lib/bot-teams-api.ts`, `docs/api-endpoints.md`.
- **Selesai bila**: jumlahnya cocok dengan batas di atas; chat tanpa Bot tidak terhitung.
- **Verifikasi**: unittest backend.

### 38.12a2 🔒: hapus Bot dan Team beserta chatnya

- **Isi**: hapus Bot dan Team ikut menghapus chat milik Bot; tombol "Delete bot" (selain Boss); dialog seperti di atas untuk Bot dan Team (`team-section.tsx:178`); daftar chat di UI ikut bersih. Penghapusan dan dialog dalam **satu PR**, karena tombol hapus Team sudah ada dan tidak boleh menghapus chat tanpa menyebutnya.
- **Berkas** (±9): `store/bots.py`, `store/bot_teams.py`, `routers/bots.py`, `routers/bot_teams.py`, `bots-section.tsx`, `team-section.tsx`, `lib/bot-teams-api.ts`, `lib/chat-store.ts`, `docs/api-endpoints.md`.
- **Selesai bila**: hanya chat milik Bot yang terhapus; chat tanpa Bot utuh; chat berjalan membuat hapus ditolak utuh; folder kerja tidak disentuh; backup (bila disetujui) dibuat lebih dulu; pekerjaan terkait tampil berhenti dengan alasan.
- **Verifikasi**: unittest backend (batas chat, Bot diarsipkan, Bot dipindah, chat berjalan, gagal di tengah membatalkan semua); Vitest dialog; screenshot.

### 38.12b 🔒: backend untuk General dan Boss General

- **Isi**: penanda "General dihapus"; hapus Boss General diizinkan; `ensure_all_team_bosses` melewati General yang ditandai; daftar Team tidak memuatnya; `umum` tetap sah sebagai lingkup. Karena barisnya tetap ada, cascade tidak berjalan: catatan General dikosongkan, usulan Team-nya dihapus, dan chat Boss General serta Bot diarsipkan di General dihapus lewat jalur 38.12a2. Sesudahnya chat biasa **tidak lagi membaca catatan itu** (`bot_memory.py:187-197`). Bot aktif selain Boss menghalangi hapus, sama seperti Team lain.
- **Berkas** (±6): `store/bot_teams.py`, `store/bots.py`, `routers/bot_teams.py`, `routers/bots.py`, `docs/api-endpoints.md`.
- **Periksa dulu**: chat, kanal, dan jadwal tanpa Boss General berjalan di jalur biasa; `dispatch_bot` di lingkup `umum`.
- **Selesai bila**: sesudah hapus dan nyala ulang, General dan Boss General tidak muncul lagi; chat baru, jadwal, webhook, dan kanal tanpa Team tetap berjalan; catatan General tidak lagi masuk prompt; chat tanpa Bot dan data lain tidak berubah.
- **Verifikasi**: unittest baru untuk tiap jalur di atas; tes Team dan Bot yang ada.

### 38.12c 🔒: tampilan tanpa General

- **Isi**: tombol hapus untuk General dan Boss General; UI berfungsi dengan nol Team dan nol Bot (tanpa Team cadangan `DEFAULT_GENERAL_TEAM`); keadaan kosong dengan ajakan membuat Team. Dialog hapus General memakai dialog 38.12a2 dan menyebut bahwa catatan bersama terhapus dan chat biasa tidak lagi membacanya.
- **Berkas** (±9): `lib/bot-teams-api.ts`, `sidebar-recents.tsx`, `team-list.tsx`, `create-bot-modal.tsx`, `team-section.tsx`, `bots-section.tsx`, `lib/cross-team-signals.ts`, `bot-first-screen.tsx`, `lib/chat-store.ts`.
- **Selesai bila**: chat lama tanpa Bot tetap tampil di daftar Chats; dialog General menyebut jumlah yang hilang dan catatan bersama; tidak ada galat atau Team hantu saat daftar kosong.
- **Verifikasi**: Vitest keadaan kosong; typecheck; lint; screenshot.

### 38.12d 🔒: pemasangan baru dimulai kosong

- **Isi**: hanya pada database yang baru dibuat (`version < 1` di `store/migrate.py:101`), sesudah migrasi: hapus Boss General bawaan dan tandai General dihapus. Database lama tidak disentuh. Berkas migrasi lama tidak diubah.
- **Berkas** (±4): `store/migrate.py`, `store/bot_teams.py`, onboarding bila mengandaikan Boss, `docs/`.
- **Tes**: fixture yang butuh General dan Boss memanggil satu helper bersama; perilaku produksi tidak dibedakan saat tes. Banyak berkas tes ikut berubah.
- **Selesai bila**: pemasangan baru menampilkan nol Team dan nol Bot dan bisa langsung chat; naik versi dari 1.13.2 tidak mengubah Team atau Bot.
- **Verifikasi**: unittest database baru vs database lama; suite penuh di CI; uji data dir kosong di Electron.

## Keputusan pemilik

| Tanggal | No. | Hal | Keputusan |
|---|---|---|---|
| 2026-12-31 | 1 | Rahasia rusak saat Works masih bisa menjawab | Tanda kecil di baris yang rusak; tanpa kartu kuning di Settings. |
| 2026-12-31 | 2 | Chat lama dengan Bot yang dihapus | **Ikut terhapus** (berbeda dari saran). |
| 2026-12-31 | 3 | Kepribadian dan ingatan Bot | Ikut terhapus sesudah peringatan; Archive ditawarkan sebagai gantinya. |
| 2026-12-31 | 4 | Catatan bersama General | **Ikut terhapus** sesudah peringatan (berbeda dari saran); chat biasa tidak lagi membacanya. |
| 2026-12-31 | 5 | Boss Team lain | Hanya terhapus bersama Teamnya. |
