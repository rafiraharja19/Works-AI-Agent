# Rencana: setiap Bot punya susunan tab sendiri (38.13)

Dibuat 2026-12-31. Status: **direncanakan, menunggu perintah mulai**. Dokumen ini hanya audit dan rencana; kode produk belum diubah.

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

### 2.4 Beban memori

Susunan yang tidak tampil tidak dirender; bebannya hanya data (diperkirakan beberapa KB per Bot). Yang berat adalah terminal (riwayat 5.000 baris per terminal) dan browser (proses tampilan sendiri), dan keduanya sudah hidup hari ini selama tabnya ada. Jadi susunan per Bot tidak menambah beban berarti untuk jumlah tab yang sama. **Angka ini perkiraan dari kode, belum diukur**; irisan 38.13b mengukurnya.

## 3. Perilaku yang diusulkan

1. Setiap Bot punya susunan sendiri: daftar tab, urutan, tab aktif, split panel, dan ukurannya. Terminal, browser, berkas, dan side chat yang dibuka saat susunan Bot itu tampil, tinggal di sana.
2. Klik Bot di sidebar mengganti **seluruh** area tab dengan keadaan terakhir Bot itu. Tidak ada tab yang ditambahkan.
3. Bot yang belum punya tab: tampil chat terbarunya; bila belum pernah chat, layar pertama Bot (seperti sekarang). Ini juga berlaku setelah semua tabnya ditutup.
4. Chat biasa, "New chat" (Ctrl+N), dan Recents memakai **satu susunan umum**. Membukanya saat berada di susunan Bot kembali ke susunan umum. Lihat keputusan K1.
5. Chat milik Bot yang dibuka dari notifikasi, Activity, atau tautan pindah ke susunan Bot pemiliknya. Lihat keputusan K2.
6. Pindah Bot tidak menutup dan tidak menghentikan apa pun: run chat, terminal, dan browser tetap berjalan, dan berkas belum disimpan tetap ada.
7. Setelah aplikasi dibuka lagi, susunan yang terakhir tampil muncul kembali; Bot lain memulihkan susunannya saat diklik.
8. Bot diarsipkan: susunannya disimpan. Bot dihapus: susunannya ikut dibuang; bila ada berkas belum disimpan di dalamnya, penghapusan ditahan dengan pesan yang sama seperti hapus Team sekarang.

### 3.1 Tab lama yang bercampur (pembukaan pertama)

Dijalankan sekali, hanya di data lokal aplikasi, tanpa menyentuh database:

1. Salin dulu setiap susunan Team lama ke kunci cadangan (`works.workspaceLayout.backup-38.13:<teamId>`). Cadangan tidak pernah ditimpa.
2. Tab yang punya `botId` (chat Bot, layar awal Bot, pengaturan Bot) pindah ke susunan Bot itu, dalam satu panel, urutannya sama. `tabId` tidak berubah, jadi terminal, browser, dan suntingan tidak terputus.
3. Tab lain tetap di susunan umum. Tab lain dari Team selain "umum" digabung ke susunan umum, supaya tidak ada tab yang terkurung di susunan yang tidak bisa dibuka lagi.
4. Panel yang menjadi kosong ditutup. Bila gabungan butuh lebih dari 4 panel, tab masuk ke panel pertama.
5. Tanda selesai ditulis **terakhir**. Bila gagal di tengah (misalnya penyimpanan penuh), susunan lama tetap dipakai dan dicoba lagi pada pembukaan berikutnya.

Chat Bot yang dulu dibuka lewat Recents tidak punya `botId`, jadi tetap di susunan umum. Itu sejalan dengan K1 pilihan A.

### 3.2 Perbedaan dengan Orca

| Perbedaan | Alasan |
|---|---|
| Chat biasa dan Recents berbagi satu susunan umum; di Orca tiap workspace punya sendiri. | Pemilik meminta perilaku ini tidak berlaku untuk chat biasa dan Recents. |
| Bot tanpa tab menampilkan chat terbaru atau layar pertama Bot; Orca membuat tab "Home". | Works tidak punya tab Home; layar pertama Bot sudah berfungsi sama. |
| Draf composer tidak bertahan setelah aplikasi ditutup. | Sudah begitu sekarang dan tidak bagian dari permintaan ini. |
| Chat baru dari tombol "+" di susunan Bot tetap chat biasa. Lihat K3. | Tidak memperluas cakupan. |

## 4. Irisan

Urutan wajib: **38.9 → 38.13a → 38.13b → 38.13c**, lalu 38.13d setelah 38.12a2. Jangan jalankan 38.13b bersamaan dengan 38.12a2 atau 38.12c (berkas sama: `team-list.tsx`, `sidebar-recents.tsx`). Bila PR #1282 (Starred di sidebar) masuk lebih dulu, 38.13b berangkat dari main terbaru. Mockup PR #1281 (ubah Bot dari chat, panel kanan) tidak bertabrakan: panel apa pun yang dibuka dari chat Bot masuk ke susunan Bot itu.

Semua irisan: tes ditulis lebih dulu dan gagal sebelum perbaikan; `npm run typecheck -w @works/ui`, `npm run lint -w @works/ui`, Vitest berkas terdampak (`--maxWorkers=2`), dan uji Electron nyata terang + gelap dengan screenshot untuk yang mengubah tampilan.

### 38.13a — Penyimpanan mengenal susunan Bot (tanpa perubahan perilaku). Ukuran M

- Berkas produksi: `lib/workspace/store.ts`, `lib/workspace/persistence.ts`, `lib/workspace/index.ts`, `components/resources/resource-panel.tsx`, `components/bots/cross-team-activity-popover.tsx`, `components/bots/cross-team-signal-bridge.tsx`, `lib/cross-team-signals.ts`, `components/settings/team-section.tsx`.
- Isi: peta susunan menerima kunci `bot:<botId>` di samping Team; fungsi `focusTab(tabId)` yang mencari sendiri susunan pemilik tab (menggantikan pasangan `switchTeam` + `getTeamLayout`); susunan yang dimuat dibersihkan dari target terhapus.
- Selesai bila: tampilan sama persis seperti sekarang; terminal dan browser di susunan Bot yang tidak tampil terhitung hidup.
- Verifikasi: tes store (simpan, muat, `focusTab`, `collectAllLiveTabs` mencakup susunan Bot) dan tes pemakai yang diubah.

### 38.13b 🔒 — Klik Bot mengganti seluruh susunan, dan pemindahan tab lama. Ukuran L

- Berkas produksi: `lib/workspace/migrate-bot-layouts.ts` (baru), `lib/workspace/store.ts`, `components/bots/team-list.tsx`, `components/sidebar-recents.tsx`, `components/workspace/workspace-provider.tsx`, `components/bots/create-bot-modal.tsx`, `components/settings/agent-instructions.tsx`, `components/settings/bot-automation.tsx`, `components/bots/bot-first-screen.tsx`.
- Isi: aturan bagian 3 nomor 1-4 dan 6-7, plus bagian 3.1. Aturan arah dipusatkan di `openOrFocusWorkspaceTab`: tab dengan `botId` masuk susunan Bot; Recents dan "New chat" meminta susunan umum; sisanya ke susunan yang tampil.
- 🔒 karena memindahkan data lokal pengguna.
- Selesai bila: Bot A dengan 3 tab dan split → klik Bot B → tab A tidak terlihat dan tidak ada tab tambahan → kembali ke A persis sama (urutan, tab aktif, ukuran panel). Tab campuran lama terpisah dengan benar pada pembukaan pertama dan cadangannya ada. Terminal dan run chat Bot A tetap berjalan saat B tampil. Berkas belum disimpan di A masih berisi suntingan setelah kembali.
- Verifikasi: tes pemindahan (campuran, dua Team, lebih dari 4 panel, penyimpanan penuh, dijalankan dua kali); tes pindah Bot saat percakapan masih dimuat dan saat draf baru menerima id; tes Electron yang menyemai kunci lama `works.workspaceLayout.v1` di `WORKS_DATA_DIR` terisolasi; catat pemakaian memori dengan 1 dan 5 susunan Bot.

### 38.13c — Jalur lain membuka di susunan yang benar. Ukuran M

- Berkas produksi: `components/workspace/workspace-provider.tsx`, `routes/chat.tsx`, `lib/browser/session.ts`, `lib/side-chat/window-bridge.ts`, `lib/workspace/store.ts`.
- Isi: aturan bagian 3 nomor 5 (tautan `/chat?c=` untuk chat Bot); tab browser yang dibuka agen masuk ke susunan pemilik percakapannya, bukan ke yang kebetulan tampil (periksa dulu apakah pemiliknya diketahui; bila tidak, tanya sebelum mengubah desktop).
- Selesai bila: notifikasi atau tautan chat Bot B saat di Bot A pindah ke susunan B; run latar Bot A tidak menambah tab di layar Bot B.
- Verifikasi: tes provider dan browser session; uji Electron jalur tautan.

### 38.13d — Hapus Bot membuang susunannya. Ukuran S. Setelah 38.12a2

- Berkas produksi: `lib/workspace/store.ts`, berkas dialog hapus dari 38.12a2, `components/settings/team-section.tsx`.
- Selesai bila: hapus Bot atau Team membuang susunan dan menghentikan terminal serta browser di dalamnya; berkas belum disimpan menahan penghapusan; arsip tidak membuang apa pun.
- Verifikasi: tes dialog dan store.

### 38.13e — Posisi gulir chat diingat (hanya bila K4 = A). Ukuran S

- Berkas produksi: `components/chat-pane-content.tsx`.
- Selesai bila: gulir ke tengah chat, pindah Bot, kembali, posisi sama; chat yang tadinya di bawah tetap mengikuti jawaban baru.
- Verifikasi: tes komponen dan uji Electron.

## 5. Keputusan untuk pemilik

**K1. Chat milik Bot yang diklik dari Recents dibuka di mana?**

- **A (disarankan):** di susunan umum, sama seperti chat biasa. Ini sesuai kalimat "tidak berlaku di chat biasa atau recent".
- B: pindah ke susunan Bot pemiliknya, seperti Orca.
- C: di susunan yang sedang tampil, apa pun itu. Susunan Bot bisa tercampur lagi.

**K2. Chat milik Bot yang dibuka dari notifikasi, Activity, atau tautan dibuka di mana?**

- **A (disarankan, seperti Orca):** pindah ke susunan Bot pemiliknya.
- B: di susunan umum, seperti Recents.

**K3. Chat baru dari tombol "+" saat susunan Bot tampil itu chat apa?**

- **A (disarankan):** chat biasa seperti sekarang, hanya tabnya tinggal di susunan Bot. Perilaku Orca untuk hal ini tidak dipastikan.
- B: otomatis chat dengan Bot itu (masuk irisan tambahan).

**K4. Posisi gulir chat ikut diingat saat pindah Bot?**

- **A (disarankan, seperti Orca):** ya, selama aplikasi terbuka (irisan 38.13e).
- B: tidak; chat tampil di bagian bawah seperti sekarang.

Catatan perubahan yang terasa: setelah 38.13b, klik Bot membuka tab terakhirnya, bukan chat terbarunya. Chat baru dari automasi tetap terlihat di Recents dan Activity.
