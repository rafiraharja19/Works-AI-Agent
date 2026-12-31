# Rencana: setiap Bot punya susunan tab sendiri (38.13)

Dibuat 2026-12-31, diperbarui 2026-12-31 dengan keputusan pemilik (bagian 5). Status: **direncanakan, menunggu perintah mulai**. Dokumen ini hanya audit dan rencana; kode produk belum diubah. Mockup yang bisa diklik: [mockup-tab-per-bot.html](mockup-tab-per-bot.html).

Permintaan pemilik (2026-12-31): "Ketika user berpindah tab dari satu bot profile ke bot profile lainnya, maka isi tab dan konfigurasinya mengikuti konfigurasi terakhir bot profile itu, bukan menambah tab chat baru. INI PERILAKU ORCA, COBA KAMU AUDIT. Perilaku ini tidak berlaku di chat biasa atau recent."

## 1. Audit Orca

Sumber: kode publik `stablyai/orca`, commit `fb0168b66e05a55244ad70e6b9395b8207321f3c` (2026-12-31), hanya dibaca. Orca tidak dijalankan, jadi semua kesimpulan berasal dari kode. Singkatan `r/` = `src/renderer/src/`.

Intinya: **setiap Bot punya folder workspace sendiri**, dan Orca menyimpan tab per workspace. Pindah Bot sama dengan pindah workspace.

| Pertanyaan | Temuan | Berkas dan baris |
|---|---|---|
| Klik Bot di sidebar | Membuka workspace Bot pada tab aktif terakhirnya, dan memfokuskan grup panel tab itu. | `r/lib/bot-home-open.ts:93-142` |
| Bot yang belum pernah dibuka, atau tidak punya tab | Membuka tab "Home" (chat Bot), dibuat bila belum ada. | `r/lib/bot-home-open.ts:143-155`, `:47-52`, `:157-316` |
| Daftar tab, urutan, tab aktif | Disimpan per workspace: `unifiedTabs`, `tabsByWorktree`, `activeTabIdByWorktree`, `activeGroupIdByWorktree`. | `src/shared/workspace-session/workspace-session-state-types.ts:60-106` |
| Split panel dan ukurannya | Disimpan per workspace: `tabGroups`, `tabGroupLayouts`. | berkas sama, `:101-106` |
| Tab selain chat | Terminal, browser, dan berkas editor ikut disimpan per workspace. Teks berkas yang belum disimpan ikut disimpan. | berkas sama, `:66-98`; `workspace-session-draft-retention.ts:1-30` |
| Draf composer | Disimpan di IndexedDB, jadi bertahan setelah aplikasi ditutup. | `r/store/native-chat/drafts/native-chat-composer-draft-storage.ts:1`, `:186-188` |
| Posisi gulir chat | Diingat per tab, hanya di memori. Hilang setelah aplikasi ditutup. | `r/components/native-chat/viewport/navigation/use-native-chat-reading-position.ts:20-25`; `r/components/native-chat/pane/ownership/native-chat-view-memory.ts:32` |
| Model dan mode | Tidak ada di skema susunan per workspace, jadi diperkirakan menempel ke sesi chat. **Tidak dipastikan.** | `workspace-session-tab-schemas.ts` (tidak ada bidang model) |
| Kapan disimpan dan dipulihkan | Keadaan ditulis ke sesi aplikasi saat berubah dan dibaca saat aplikasi dibuka. Aplikasi kembali ke workspace aktif terakhir; Bot lain kembali ke tabnya saat diklik. Jeda penulisan **tidak dipastikan**. | `r/lib/workspace/persistence/session-write-subscriber.ts`; `r/app-shell/session-restore/use-app-startup-hydration.ts:170-180` |
| Agen atau terminal di Bot yang ditinggalkan | Tetap hidup. Pindah hanya mengganti tampilan; tidak ada panggilan berhenti. Terminal tersembunyi boleh dilepas dari layar ("park"), prosesnya tidak dimatikan. **Tidak diuji langsung.** | `r/lib/bot-home-open.ts:97-155`; `r/components/terminal-pane/parking/retention/terminal-hidden-worktree-retention.ts:44-60` |
| Membuka chat Bot lain dari Activity | Seluruh tampilan pindah ke workspace Bot itu, lalu tabnya dipilih. | `r/components/activity/thread-list/activity-thread-actions.ts:122-160` |
| Membuka dari notifikasi atau tautan | Membuka halaman Bot pemiliknya, lalu chat atau item yang diminta. | `r/app-shell/window-ownership/open-requested-bot-target.ts:29-90` |
| Membuka dari pencarian (jump palette) | **Tidak diperiksa rinci.** | — |
| Workspace biasa (bukan Bot) | Mekanismenya sama, tiap workspace punya tab sendiri. Orca tidak punya daftar "Recents" campuran seperti Works. | `workspace-session-state-types.ts:60-106` |
| Bot dihapus | Ada konfirmasi. Penghapusan ditahan bila ada berkas belum disimpan, tab Bot dibersihkan, pekerja yang jadi yatim dihentikan, folder Bot tetap di disk. | `r/components/bots/core/use-delete-bot.ts:14-80`; `src/main/runtime/rpc/methods/bots/roster/delete-cleanup.ts:84-110` |
| Bot diarsipkan | **Tidak ditemukan** fitur arsip Bot. | — |
| Daftar chat sebuah Bot | Halaman Bot punya tab "Chats": kotak cari di atas, lalu semua chat sebagai baris. | `r/components/bots/chats/BotChatsPanel.tsx` |
| Chat Bot di sidebar | Chat juga tampil di bawah baris Bot; yang lama dilipat di balik "Show N older". Menu baris: Open dan Delete chat. | `r/components/bots/sidebar/rows/BotSidebarChats.tsx`, `r/components/bots/sidebar/BotSidebarOlderChats.tsx`, `r/components/bots/chat-tree/BotChatRowMenu.tsx` |

## 2. Audit Works sekarang

### 2.1 Sebab klik Bot menambah tab

Susunan tab disimpan **per Team**, bukan per Bot (`lib/workspace/store.ts`, `layoutsByTeam`; kunci `works.workspaceLayout.v1:<teamId>`). `handleSelectBot` di `components/bots/team-list.tsx` (sekitar baris 275-305) hanya berganti Team bila Team-nya beda, lalu memanggil `openOrFocusWorkspaceTab` dengan chat terbaru Bot itu. Chat Bot B tidak cocok dengan tab mana pun di susunan Team, jadi tab baru ditambahkan di samping tab Bot A. Akibat kedua: klik Bot selalu melompat ke chat terbaru, bukan ke tab yang terakhir dibuka.

### 2.2 Yang sudah disimpan per Team

Disimpan di localStorage: pohon split dan rasionya, panel (maksimal 4) beserta urutan tab, tab aktif, urutan pemakaian terakhir, preset, panel aktif, dan Team aktif. Terminal dan browser kembali dalam keadaan tidur setelah aplikasi dibuka lagi. Tab agen tidak disimpan.

Tidak ikut susunan, jadi tidak terpengaruh perpindahan Bot:

- Draf composer, model, dan mode: menempel ke percakapan (`lib/chat-store.ts`). Draf hanya di memori (hilang setelah aplikasi ditutup); percakapan lama menyimpan model dan modenya di server.
- Suntingan berkas yang belum disimpan: di memori per `tabId` (`lib/docx-edit.ts`), tetap ada walau tab dilepas dari layar. Penjaganya hanya bekerja saat tab ditutup, dan saat keluar aplikasi.
- Posisi gulir: tab berkas diingat (`components/file-preview/remembered.ts`); chat tidak.

### 2.3 Hal yang mudah rusak

- `lib/terminal/session.ts:130` dan `lib/browser/session.ts` mematikan terminal atau browser yang tabnya tidak ada di `collectAllLiveTabs()`. Susunan Bot **harus** berada di peta yang sama, kalau tidak pekerjaan berjalan mati.
- `components/workspace/workspace-provider.tsx` menyamakan percakapan aktif dengan tab aktif, dan dapat menambah tab ke susunan yang sedang tampil. Bila percakapan Bot A baru selesai dimuat setelah pengguna pindah ke Bot B, chat A bisa masuk ke susunan B. Ini wajib diuji.
- Pembersihan tab yang targetnya sudah terhapus hanya berjalan sekali pada susunan yang sedang tampil. Susunan Bot yang dimuat belakangan harus dibersihkan saat dimuat.
- Recents memuat juga chat milik Bot (daftar percakapan tidak menyaring `bot_id`).
- Daftar percakapan di aplikasi hanya 30 terbaru (plus yang berbintang). Lampu baris Bot, pratinjau Team, dan "chat terbaru Bot" dihitung dari daftar itu. Membuang chat Bot di server akan mematikan lampunya; membuangnya hanya di tampilan membuat Recents bisa nyaris kosong.
- Klik Bot memanggil `markTeamConversationsRead` (`team-list.tsx`): **semua** chat Team dianggap sudah dibaca. Begitu klik Bot tidak lagi membuka chat terbaru, tanda belum dibaca bisa hilang tanpa chatnya pernah terlihat.

### 2.5 Jalan yang sudah ada untuk menemukan chat lama

| Tempat | Sekarang | Cukup untuk chat Bot? |
|---|---|---|
| Layar pertama Bot (`bot-first-screen.tsx`) | Starter prompt dan composer. Tidak ada daftar chat. | Belum. |
| Menu baris Bot | **Tidak ada** menu titik tiga atau klik kanan. Direncanakan di [rencana-bot-dari-chat.md](rencana-bot-dari-chat.md). | Belum. |
| Menu "+" tab (`new-tab-menu.tsx`) | Sudah ada butir "New chat with <Bot>". | Untuk chat baru saja. |
| Search (`chat-history-search-modal.tsx`) | Mencari judul dan isi semua chat, termasuk chat Bot dan yang diarsipkan. Tanpa kata kunci hanya 5 terbaru. | Untuk yang diingat kata kuncinya. |
| Archived chats (`chat-archive-dialog.tsx`, dari header Chat dan Settings › Data) | Semua chat terarsip, bisa dipulihkan dan dibuka. | Ya, untuk yang diarsipkan. |
| Recents di web remote | Web remote tidak memuat daftar Team (`/api/bot-teams` tidak diizinkan di `remote_access.py`), jadi tidak ada baris Bot. | Recents satu-satunya daftar di sana. |

### 2.4 Beban memori

Susunan yang tidak tampil tidak dirender; bebannya hanya data (diperkirakan beberapa KB per Bot). Yang berat adalah terminal (riwayat 5.000 baris per terminal) dan browser (proses tampilan sendiri), dan keduanya sudah hidup hari ini selama tabnya ada. Jadi susunan per Bot tidak menambah beban berarti untuk jumlah tab yang sama. **Angka ini perkiraan dari kode, belum diukur**; irisan 38.13b mengukurnya.

## 3. Perilaku yang diusulkan

1. Setiap Bot punya susunan sendiri: daftar tab, urutan, tab aktif, split panel, dan ukurannya. Terminal, browser, berkas, dan side chat yang dibuka saat susunan Bot itu tampil, tinggal di sana.
2. Klik Bot di sidebar mengganti **seluruh** area tab dengan keadaan terakhir Bot itu. Tidak ada tab yang ditambahkan.
3. Bot yang belum punya tab: tampil chat terbarunya; bila belum pernah chat, layar awal Bot. Ini juga berlaku setelah semua tabnya ditutup.
4. Chat biasa dan "New chat" di sidebar (Ctrl+N) memakai **satu susunan umum**. Membukanya saat berada di susunan Bot kembali ke susunan umum.
5. Chat milik Bot **selalu** dibuka di susunan Bot pemiliknya, dari mana pun: notifikasi, Activity, tautan (K2), Search, dan dialog arsip.
6. Tombol "+" di susunan Bot membuat chat baru **dengan Bot itu** (K3): tab layar awal Bot; percakapannya baru dibuat saat pesan pertama dikirim, lewat jalur yang sudah ada. Terminal, browser, dan berkas dari "+" tetap seperti biasa.
7. Pindah Bot tidak menutup dan tidak menghentikan apa pun: run chat, terminal, dan browser tetap berjalan, dan berkas belum disimpan tetap ada.
8. Setelah aplikasi dibuka lagi, susunan yang terakhir tampil muncul kembali; Bot lain memulihkan susunannya saat diklik.
9. Posisi gulir tiap chat diingat selama Works terbuka (K4).
10. Bot diarsipkan: susunannya disimpan. Bot dihapus: susunannya ikut dibuang; bila ada berkas belum disimpan di dalamnya, penghapusan ditahan dengan pesan yang sama seperti hapus Team sekarang.

### 3.0 Chat Bot keluar dari Recents (K1) dan tempat menemukannya lagi

**Satu tempat: daftar "Chats" di layar awal Bot.** Layar awal Bot sudah berupa tab (`bot-chat`), jadi tidak ada halaman atau jenis tab baru. Cara membukanya:

- Menu titik tiga atau klik kanan baris Bot → **Chats** (menu yang sama dengan [rencana-bot-dari-chat.md](rencana-bot-dari-chat.md); dirancang sekali).
- Tombol "+" di susunan Bot: layar awal yang sama, composer di atas dan daftar di bawahnya.
- Otomatis, bila Bot belum punya tab dan belum pernah chat.

Isi daftar: kotak "Search chats", kelompok **Starred**, lalu **Chats** (terbaru dulu, ikon kanal untuk Telegram/WhatsApp/jadwal, waktu, lampu status), "Show more" (30 per halaman), dan "Show archived". Menu baris sama dengan baris Recents (Rename, Star, Export, Open parallel, Archive, Delete conversation); komponennya dipindah dan dipakai berdua, tidak digandakan. Daftarnya diambil dari server per Bot, jadi chat lama di luar 30 terbaru tetap muncul.

Aturan Recents, satu kalimat: **chat keluar dari Recents hanya bila baris Bot pemiliknya ada di sidebar.**

| Keadaan | Recents | Ditemukan di |
|---|---|---|
| Chat Bot aktif | Tidak tampil | Daftar Chats Bot, Search, lampu baris Bot |
| Chat Bot berbintang | Tidak tampil, juga tidak di "Starred" sidebar | Kelompok Starred di daftar Chats Bot |
| Chat Bot diarsipkan | Tidak (seperti semua arsip) | "Show archived" di daftar Bot, Archived chats, Search. Memulihkan mengembalikannya ke daftar Bot |
| Chat Telegram, WhatsApp, jadwal, webhook, atau tugas latar yang punya `bot_id` | Tidak tampil, apa pun kanalnya | Daftar Chats Bot itu, dengan ikon kanal |
| Chat dari kanal tanpa `bot_id` | Tampil seperti sekarang | Recents |
| Chat Boss, termasuk Boss General | Tidak tampil: Boss adalah Bot | Daftar Chats Boss. "New chat" biasa tidak punya `bot_id`, jadi tetap di Recents |
| Bot diarsipkan, atau Team-nya diarsipkan | **Tetap tampil** | Recents; dibuka di susunan umum karena tidak ada baris Bot. Kembali ke profil saat Bot dipulihkan |
| Bot sudah dihapus tetapi chatnya masih ada | **Tetap tampil** | Recents |
| Bagian Teams disembunyikan di sidebar, atau daftar Team gagal dimuat | **Tetap tampil** | Recents |
| Web remote | **Tetap tampil** (tidak ada baris Bot di sana) | Recents, seperti sekarang |
| Team disembunyikan oleh "hide quiet teams" | Tidak tampil (tidak bolak-balik mengikuti keheningan Team) | Search, atau matikan pilihan itu |
| Hasil Search | Tetap memuat semua chat | Klik membuka susunan Bot pemiliknya |

**Tanda belum dibaca dan sedang bekerja** tetap di baris Bot (dan baris Team) seperti sekarang, dan juga per baris di daftar Chats. Klik Bot **berhenti** menandai seluruh Team sudah dibaca; chat baru dianggap dibaca saat chatnya dibuka. Bila chat yang belum dibaca bukan tab aktif terakhir, lampu tetap menyala sampai dibuka dari daftar Chats.

**Recents tidak lagi disaring per Team.** Tanpa ini, klik Bot di Team lain mengosongkan Recents, karena chat Bot sudah keluar dan chat biasa milik Team lain. Recents memuat semua chat yang tidak keluar menurut tabel di atas.

**Server (tanpa migrasi):** `GET /api/conversations` mendapat `bot_id=<id>` (daftar satu Bot, berlaku juga untuk `archived` dan `q`) dan `separate_bot_chats=true` (30 baris halaman dihitung dari chat yang tinggal di Recents; 30 chat Bot terbaru ikut sebagai baris tambahan bertanda, supaya lampu dan pratinjau Team tidak hilang). Tanda itu hanya untuk Bot aktif di Team aktif. Aplikasi tidak mengirim parameternya di web remote atau saat bagian Teams disembunyikan. Indeks `conversations_bot_updated_idx` sudah ada.

### 3.1 Tab lama yang bercampur (pembukaan pertama)

Dijalankan sekali, hanya di data lokal aplikasi, tanpa menyentuh database:

1. Salin dulu setiap susunan Team lama ke kunci cadangan (`works.workspaceLayout.backup-38.13:<teamId>`). Cadangan tidak pernah ditimpa.
2. Tab yang punya `botId` (chat Bot, layar awal Bot, pengaturan Bot) pindah ke susunan Bot itu, dalam satu panel, urutannya sama. `tabId` tidak berubah, jadi terminal, browser, dan suntingan tidak terputus.
3. Tab lain tetap di susunan umum. Tab lain dari Team selain "umum" digabung ke susunan umum, supaya tidak ada tab yang terkurung di susunan yang tidak bisa dibuka lagi.
4. Panel yang menjadi kosong ditutup. Bila gabungan butuh lebih dari 4 panel, tab masuk ke panel pertama.
5. Tanda selesai ditulis **terakhir**. Bila gagal di tengah (misalnya penyimpanan penuh), susunan lama tetap dipakai dan dicoba lagi pada pembukaan berikutnya.

Chat Bot yang dulu dibuka lewat Recents tidak punya `botId` di tabnya. Saat pemindahan, `bot_id` percakapannya dicari dari daftar percakapan; yang tidak ditemukan tetap di susunan umum dan pindah saat dibuka lagi.

### 3.2 Perbedaan dengan Orca

| Perbedaan | Alasan |
|---|---|
| Chat biasa berbagi satu susunan umum; di Orca tiap workspace punya sendiri. | Pemilik meminta perilaku ini tidak berlaku untuk chat biasa. |
| Bot tanpa tab menampilkan chat terbaru atau layar awal Bot; Orca membuat tab "Home". | Works tidak punya tab Home; layar awal Bot sudah berfungsi sama. |
| Daftar chat ada di layar awal Bot, tidak bersarang di bawah baris Bot di sidebar. | Sidebar Works sudah memuat Team, Bot, dan Recents. |
| Draf composer tidak bertahan setelah aplikasi ditutup. | Sudah begitu sekarang dan tidak bagian dari permintaan ini. |

## 4. Irisan

Urutan wajib: **38.8–38.11 → 38.13a → 38.13b → 38.14a (menu baris) → 38.13c → 38.13f → 38.13g**, semuanya sebelum 38.12; 38.13e kapan saja setelah 38.13b; 38.13d setelah 38.12a2. **38.13f (daftar chat Bot) wajib merge sebelum 38.13g (chat Bot hilang dari Recents).** Urutan gabungan dengan panel kanan Bot dan Team ada di [rencana-bot-dari-chat.md](rencana-bot-dari-chat.md). Jangan jalankan 38.13b, 38.13f, atau 38.13g bersamaan dengan 38.14 atau 38.12 (berkas sama: `team-list.tsx`, `sidebar-recents.tsx`). PR #1282 (Starred di sidebar) sudah merge, jadi 38.13b berangkat dari main terbaru. Mockup PR #1281 (ubah Bot dari chat, panel kanan) tidak bertabrakan: panel apa pun yang dibuka dari chat Bot masuk ke susunan Bot itu.

Semua irisan: tes ditulis lebih dulu dan gagal sebelum perbaikan; `npm run typecheck -w @works/ui`, `npm run lint -w @works/ui`, Vitest berkas terdampak (`--maxWorkers=2`), dan uji Electron nyata terang + gelap dengan screenshot untuk yang mengubah tampilan.

### 38.13a — Penyimpanan mengenal susunan Bot (tanpa perubahan perilaku). Ukuran M

- Berkas produksi: `lib/workspace/store.ts`, `lib/workspace/persistence.ts`, `lib/workspace/index.ts`, `components/resources/resource-panel.tsx`, `components/bots/cross-team-activity-popover.tsx`, `components/bots/cross-team-signal-bridge.tsx`, `lib/cross-team-signals.ts`, `components/settings/team-section.tsx`.
- Isi: peta susunan menerima kunci `bot:<botId>` di samping Team; fungsi `focusTab(tabId)` yang mencari sendiri susunan pemilik tab (menggantikan pasangan `switchTeam` + `getTeamLayout`); susunan yang dimuat dibersihkan dari target terhapus. *(2026-12-31, dipakai bagian 6)* fungsi `addTabToBot(botId, target)`: menambah tab ke susunan Bot, tampil atau tidak, **tanpa** memindahkan susunan, tab aktif, atau panel terfokus. Susunan tersimpan dimuat lebih dulu, jadi tidak tertimpa susunan kosong. Target yang sudah punya tab tidak ditambah lagi.
- Selesai bila: tampilan sama persis seperti sekarang; terminal dan browser di susunan Bot yang tidak tampil terhitung hidup.
- Verifikasi: tes store (simpan, muat, `focusTab`, `collectAllLiveTabs` mencakup susunan Bot) dan tes pemakai yang diubah. Tes `addTabToBot`: susunan tidak tampil yang belum dimuat (tab lama tetap ada), susunan yang sedang tampil (tab aktif dan fokus tidak berubah), susunan kosong, target ganda, dan tetap ada sesudah dimuat ulang.

### 38.13b 🔒 — Klik Bot mengganti seluruh susunan, dan pemindahan tab lama. Ukuran L

- Berkas produksi: `lib/workspace/migrate-bot-layouts.ts` (baru), `lib/workspace/store.ts`, `components/bots/team-list.tsx`, `components/sidebar-recents.tsx`, `components/workspace/workspace-provider.tsx`, `components/bots/create-bot-modal.tsx`, `components/settings/agent-instructions.tsx`, `components/settings/bot-automation.tsx`, `components/bots/bot-first-screen.tsx`.
- Isi: aturan bagian 3 nomor 1-4 dan 7-8, plus bagian 3.1. Aturan arah dipusatkan di `openOrFocusWorkspaceTab`: tab dengan `botId` masuk susunan Bot; chat biasa di Recents dan "New chat" meminta susunan umum; sisanya ke susunan yang tampil. Klik Bot tidak lagi memanggil `markTeamConversationsRead`.
- 🔒 karena memindahkan data lokal pengguna.
- Selesai bila: Bot A dengan 3 tab dan split → klik Bot B → tab A tidak terlihat dan tidak ada tab tambahan → kembali ke A persis sama (urutan, tab aktif, ukuran panel). Tab campuran lama terpisah dengan benar pada pembukaan pertama dan cadangannya ada. Terminal dan run chat Bot A tetap berjalan saat B tampil. Berkas belum disimpan di A masih berisi suntingan setelah kembali.
- Verifikasi: tes pemindahan (campuran, dua Team, lebih dari 4 panel, penyimpanan penuh, dijalankan dua kali); tes pindah Bot saat percakapan masih dimuat dan saat draf baru menerima id; tes Electron yang menyemai kunci lama `works.workspaceLayout.v1` di `WORKS_DATA_DIR` terisolasi; catat pemakaian memori dengan 1 dan 5 susunan Bot.

### 38.13c — Jalur lain membuka di susunan yang benar. Ukuran M

- Berkas produksi: `components/workspace/workspace-provider.tsx`, `routes/chat.tsx`, `lib/chat-store.ts`, `lib/browser/session.ts`, `lib/side-chat/window-bridge.ts`, `lib/workspace/store.ts`.
- Isi: aturan bagian 3 nomor 5 (tautan `/chat?c=`, notifikasi, Activity, Search, dialog arsip; `bot_id` chat di luar daftar diambil lewat `GET /api/conversations/{id}`) dan nomor 6 ("+" membuat chat dengan Bot itu); chat yang dilanjutkan saat aplikasi dibuka tidak menambah tab chat Bot ke susunan lain; tab browser yang dibuka agen masuk ke susunan pemilik percakapannya, bukan ke yang kebetulan tampil (periksa dulu apakah pemiliknya diketahui; bila tidak, tanya sebelum mengubah desktop).
- Selesai bila: notifikasi atau tautan chat Bot B saat di Bot A pindah ke susunan B; run latar Bot A tidak menambah tab di layar Bot B.
- Verifikasi: tes provider dan browser session; uji Electron jalur tautan.

### 38.13d — Hapus Bot membuang susunannya. Ukuran S. Setelah 38.12a2

- Berkas produksi: `lib/workspace/store.ts`, berkas dialog hapus dari 38.12a2, `components/settings/team-section.tsx`.
- Selesai bila: hapus Bot atau Team membuang susunan dan menghentikan terminal serta browser di dalamnya; berkas belum disimpan menahan penghapusan; arsip tidak membuang apa pun.
- Verifikasi: tes dialog dan store.

### 38.13e — Posisi gulir chat diingat. Ukuran S

- Berkas produksi: `components/chat-pane-content.tsx`.
- Selesai bila: gulir ke tengah chat, pindah Bot, kembali, posisi sama; chat yang tadinya di bawah tetap mengikuti jawaban baru.
- Verifikasi: tes komponen dan uji Electron.

### 38.13f — Daftar "Chats" Bot di layar awal dan butir menu. Ukuran M. Setelah 38.13c dan 38.14a

- Berkas produksi: `components/bots/bot-first-screen.tsx`, `components/bots/bot-chat-list.tsx` (baru), `components/conversation-row.tsx` (baru, dipindah dari `sidebar-recents.tsx`), `components/sidebar-recents.tsx`, `components/bots/team-row-menu.tsx` (butir "Chats"), `lib/conversations.ts`, `services/agent/routers/conversations.py`, `services/agent/store/chat_data.py`.
- Isi: daftar menurut bagian 3.0, dan parameter `bot_id`. Recents belum berubah.
- Selesai bila: setiap chat Bot, termasuk yang lebih lama dari 30 terbaru, berbintang, terarsip, atau datang dari kanal, bisa dibuka dari daftar Bot itu; Bot lain tidak ikut tampil; layar 720 px tidak meluap.
- Verifikasi: `test_conversations*` untuk `bot_id` (ditulis dulu), tes daftar, uji Electron terang + gelap.

### 38.13g 🔒 — Chat Bot keluar dari Recents. Ukuran M. Setelah 38.13f merge

- Berkas produksi: `components/sidebar-recents.tsx`, `lib/conversations.ts`, `lib/chat-store.ts`, `services/agent/routers/conversations.py`, `services/agent/store/chat_data.py`.
- Isi: parameter `separate_bot_chats` dan tabel bagian 3.0, termasuk Recents tanpa saringan per Team.
- 🔒 karena menyembunyikan chat pengguna dari daftar utama.
- Selesai bila: setiap baris tabel bagian 3.0 terbukti; Recents tetap penuh 30 chat biasa walau 30 percakapan terbaru milik Bot; lampu bekerja dan belum dibaca tetap ada di baris Bot.
- Verifikasi: tes server (halaman, tanda, Bot diarsipkan dan dihapus, berbintang), tes Recents untuk web remote dan Teams disembunyikan, uji Electron.

## 5. Keputusan pemilik (2026-12-31)

| | Keputusan |
|---|---|
| K1 | Jawaban pemilik sendiri: "Chat bot tidak masuk ke recent. Dia tetap di dalam bot profile masing2 yang memulainya atau memunculkannya". Recents tidak lagi memuat percakapan ber-`bot_id` (bagian 3.0). |
| K2 | Notifikasi, Activity, dan tautan pindah ke susunan Bot pemiliknya. |
| K3 | Tombol "+" di susunan Bot membuat chat baru dengan Bot itu. |
| K4 | Posisi gulir diingat selama Works terbuka (38.13e dikerjakan). |
| Urutan | Setelah perbaikan kecil 38.8–38.11, sebelum 38.12. |

Tetapan rencana yang mengikuti K1 dan boleh pemilik ubah (bagian 3.0): chat Bot berbintang juga keluar dari "Starred" sidebar; Recents tidak lagi disaring per Team; chat Bot yang tidak punya baris Bot (Bot diarsipkan, web remote) tetap di Recents.

Catatan perubahan yang terasa: setelah 38.13b, klik Bot membuka tab terakhirnya, bukan chat terbarunya. Setelah 38.13g, chat baru dari automasi Bot terlihat sebagai lampu di baris Bot, di daftar Chats Bot, dan di Activity, tidak lagi di Recents.

## 6. Tugas dari Bot lain (keputusan pemilik 2026-12-31)

**Status:** direncanakan, menunggu Fase 39. Keputusan pemilik: saat Boss mendelegasikan tugas ke Bot lain, tiru mekanisme dan perilaku Orca. Audit: [audit-orca-delegasi-bot.md](audit-orca-delegasi-bot.md). Irisan: 39.5b, 39.5c, dan 39.5d di [rencana-fase-25-34.md](rencana-fase-25-34.md).

### 6.1 Perilaku

1. `dispatch_bot(bot, task)` membuat **chat tugas** milik Bot penerima, dijalankan di latar. Ia mengembalikan id chat itu dan tidak menunggu hasil.
2. Tabnya ditambahkan ke susunan Bot penerima lewat `addTabToBot` (38.13a). Tampilan yang sedang dibuka tidak berpindah dan tidak bertambah tab. Bila jendela Works tertutup, chatnya tetap ada di daftar Chats Bot itu.
3. Baris Bot penerima menunjukkan Working, lalu belum dibaca saat selesai. Kartu izin di chat tugas menunjukkan Needs you dan tampil di Inbox.
4. Chat tugas ada di daftar Chats Bot itu dan tetap bisa dibuka sesudah tabnya ditutup. Tabnya tidak ditutup otomatis.
5. Chat pengirim mendapat kartu `Handed to <Bot>: <subject>` (`Asked <Bot>: <subject>` untuk pertanyaan, `Not sent to <Bot>: <subject>` bila ditolak). Klik pindah ke susunan Bot penerima dan membuka chat tugasnya. Kartu menampilkan mode kerja Bot penerima.
6. Jawaban kembali ke chat pengirim dan membangunkannya, ditandai `untrusted`. Gagal, ditolak, atau selesai tanpa jawaban juga diberitahukan. Bangun tunduk pada anggaran dan `automation_paused`.
7. Tugas lanjutan menyebut id chat tugas: chat dan tab yang sama. Bila tabnya sudah ditutup, tab dibuka lagi di latar. Bila chatnya dihapus atau diarsipkan, dibuat chat tugas baru dan pengirim diberi tahu. Works tidak menebak sendiri bahwa dua tugas adalah pekerjaan yang sama.
8. Penerima sibuk: tindak lanjut antre sebagai giliran berikutnya, tidak menyela.

### 6.2 Pagar Works

- Chat tugas berjalan dengan `bot_policy` **Bot penerima**, bukan izin Boss: folder kerja, tool, mode, kartu izin, anggaran, jam tenang, dan Hard Stop Bot itu berlaku. Mode Bot penerima bisa lebih longgar dari mode chat Boss; kartu oper menampilkannya sebelum pemilik menyetujui (39.5c).
- Isi tugas adalah **pesan dari Bot**, bukan pesan pemilik: tidak bisa memilih skill atau plugin, mengubah mode, menjawab kartu izin, atau memberi izin. Tanda `untrusted` giliran pengirim ikut terbawa.
- Perubahan kode di repo git dilakukan lewat sesi worktree (`start_session` 39.2) dari chat tugas.
- Dari chat tugas dan sesi anaknya, Bot tidak bisa mendelegasikan lagi (`dispatch_bot` dan `handoff` ditolak).
- Hanya anggota Team sendiri, tanpa Boss ke Boss.
- **Dua chat tugas di folder yang sama:** coordinator menjalankan paling banyak satu tugas aktif per folder kerja (termasuk folder yang bersarang); tugas berikutnya menunggu. Pagar kedua yang sudah ada, KS-4 (`main_busy_in_folder` di `run_manager.py`), menolak tulis dan shell dari chat yang mulai belakangan selagi chat lain di folder itu masih berjalan, termasuk chat Boss atau chat pemilik. Keduanya tidak mencegah tugas berikutnya menimpa hasil tugas sebelumnya secara berurutan.

### 6.3 Perbedaan dengan Orca

| Perbedaan | Alasan dan akibat |
|---|---|
| **Tanpa Home Chat.** Di Orca, kiriman tanpa id chat masuk ke Home Chat penerima. Di Works, serah tugas atau pertanyaan tanpa id chat selalu membuat chat tugas baru; `status` tanpa id chat hanya disimpan. | Works tidak punya Home Chat; menambahnya butuh skema baru. Akibat: tiap kiriman tanpa id chat menambah satu chat dan satu tab; Bot tidak membawa konteks chat tugas sebelumnya (hanya memori Bot); tidak ada satu chat per Bot tempat semua pesan terkumpul. |
| Hanya anggota Team sendiri, tanpa Boss ke Boss. | Aturan keamanan Works. |
| Kiriman dari chat tugas tidak bisa diteruskan ke Bot lain. | `nestedWorkerMaxDepth=1`. |
| Satu tugas aktif per folder kerja. | Orca tidak punya pagar ini. Akibat: dua Bot yang berbagi folder bekerja bergantian. |
