# Audit navigasi halaman di luar Settings (2026-12-23)

Hanya temuan dan usulan; kode tidak diubah. Settings diaudit worker lain. Nomor N-1 sampai N-9 adalah aturan "Navigasi panel" yang disetujui pemilik 2026-12-23 (dijadikan kontrak di `works-design.md` oleh worker lain). Inbox dan Tasks termasuk halaman kerja: yang mengikat di sana hanya N-2, N-5, N-7, N-8, N-9.

Path kode relatif terhadap `apps/ui/src/`, kecuali disebut lain. "35.5b" berarti cabang `origin/fase-35-5b-bot-items`, belum di-merge.

## 1. Ringkasan untuk pemilik

1. Ada satu kerusakan: tombol tinjau di Inbox untuk skill dan tool membuka daftar yang salah, sehingga tombol setuju tidak terlihat.
2. Pertanyaan bot bertanda "Needs you" (35.5b) tidak muncul di Inbox maupun tombol Activity.
3. Halaman Knowledge punya dua baris tab bertumpuk. Usul: tanpa tab.
4. "Apa yang sedang berjalan" tampil di empat tempat. Usul: tiap isi punya satu rumah.
5. Judul halaman sering diulang dua sampai tiga kali. Usul: cukup satu penanda di atas.
6. Saringan dan kata cari hilang saat pindah halaman lalu kembali.
7. Tombol "New ..." dan "Delete" letaknya berbeda-beda antar halaman.
8. Sudah baik: pencarian dengan keyboard, halaman tidak ditemukan, tautan lama Skills & tools, Audit log.

## 2. Tabel halaman

Klik dihitung dari sidebar. Ukuran: K kecil, S sedang, B besar.

| Halaman | Keadaan sekarang | Masalah | Usulan | Klik sebelum → sesudah | Tingkat | Ukuran |
|---|---|---|---|---|---|---|
| Inbox | Satu daftar: keputusan, berjalan di latar, kabar | Tautan tinjau skill/tool salah tujuan (N-9) | Arahkan ke daftar Waiting | 2 lalu cari sendiri → 2 | perlu | K |
| Inbox, bagian "Running in the background" | Mengulang isi Activity | Isi ganda | Hapus; rumahnya Activity | 1 → 2 | sebaiknya | K |
| Knowledge › Memory | Tab "Memory / Skills & tools", judul "Memory", lalu "Saved memories" | Tab untuk pindah halaman (N-3); posisi diulang (N-2); hapus sejajar dengan Edit (N-6) | Baris sidebar sendiri; satu jejak; Delete di menu ⋯ | 1 → 1 | sebaiknya | S |
| Knowledge › Skills & tools › Installed | Tab kedua di bawah tab pertama; dua kotak cari; empat tombol per skill | Tab bertumpuk (N-3); daftar tak dibatasi (N-5) | Satu halaman tanpa tab; 5 baris + "Show all"; aksi jarang di ⋯ | 2 → 1 | perlu | B |
| › Waiting | Antrean persetujuan dan menu "Add…" | Tersembunyi di tab ketiga; "Add…" jauh dari daftar terpasang (N-7) | Bagian paling atas Skills & tools, hanya bila ada isi; "Add…" di akhir daftar terpasang | 3 → 1 | perlu | (bagian dari baris di atas) |
| › Catalog | Rekomendasi + "Installed from the catalog" | "Installed from the catalog" mengulang Installed | Subhalaman `Skills & tools › Catalog`; hapus daftar ganda | 3 → 2 | sebaiknya | S |
| › Sources | Folder manifest, auto-approve, impor repositori | Ini pengaturan, bukan isi; nama "Sources" kabur | Subhalaman `› Catalog › Sources` di akhir Catalog | 3 → 3 | sebaiknya | K |
| Tasks › Scheduled | Judul "Tasks", tab "Scheduled", judul "Scheduled tasks" | Posisi tiga kali (N-2); form muncul di bawah daftar | Hapus judul kedua; edit sebagai halaman `Tasks › Scheduled › <nama>` | 1 → 1 | sebaiknya | S |
| Tasks › Reminders | Kartu "New reminder" di atas | N-2; N-7 (halaman lain menaruh "New" di bawah); Delete inline (N-6) | "New reminder" di akhir daftar; hapus judul kedua | 2 → 2 | sebaiknya | K |
| Tasks › Workflows | Editor mengganti daftar, keluar lewat "Close" | N-2; "Close" tidak memperingatkan perubahan belum disimpan (N-9); Delete sejajar Run/Edit | Jejak `Tasks › Workflows › <nama>`; peringatan; Delete di ⋯ | 2 → 2 | perlu (peringatan), sisanya sebaiknya | S |
| Tasks › Activity | Saringan, cari, baris dengan "Open conversation" | N-2; saringan hilang saat kembali (N-9); menunggu 13 tetapi tak bisa dijawab di sini | Simpan saringan; hapus judul kedua; baris "Waiting" menuju Inbox | 2 → 2 | sebaiknya | K |
| Tasks › Audit log | Hanya mode Developer | Judul diulang (N-2) | Hapus judul kedua saja | 2 → 2 | sudah baik | K |
| Search (Ctrl K) | Dialog "Search chats and memories" | Hasil memori membuka Knowledge tanpa menunjuk memorinya (N-9); teks kosong hanya menyebut percakapan | Bawa id memori, gulir dan fokuskan; "No matches." | 1 → 1 | sebaiknya | K |
| Popover Activity (kanan atas) | Kerja berjalan/menunggu lintas Team | Tidak memuat Item "Needs you" (35.5b) | Masukkan Item yang butuh pemilik | 1 → 1 | perlu | S |
| Sidebar Items di chat Boss (35.5b) | Needs you, Working, Stale, Done; jawab di tempat | Terpisah dari Inbox | Tetap di sini; "Needs you" juga muncul di Inbox | 1 → 1 | perlu (bagian Inbox) | S |
| `/skills-tools` | Pengalihan ke Knowledge | — | Ikuti alamat baru | — | sudah baik | K |
| Halaman tidak ditemukan, `/pair`, jendela side chat | Halaman tunggal | Tidak terlihat masalah dari kode | — | — | sudah baik | — |

### Lintas halaman

- **Cara kembali tidak seragam.** Workflows memakai "Close" (`components/tasks/workflows-tab.tsx:173-182`), jadwal memakai Cancel di bawah daftar, tab memakai `replace` sehingga tombol kembali tidak mengembalikan tab (`routes/knowledge.tsx:81-93`, `routes/tasks.tsx:54-61`). Tidak ada jejak posisi di luar Settings.
- **Saringan hilang (N-9).** Kata cari Knowledge (`routes/knowledge.tsx:46`) dan saringan Activity (`components/tasks/activity-tab.tsx:171-173`) disimpan lokal.
- **Jendela 720 px.** Tab pindah ke baris kedua di bawah 768 px (`components/app-toolbar.tsx:25`), sama dengan titik putus N-8. Inbox dan Activity 720 px pada screenshot tidak punya gulir horizontal. Sesudah ada jejak, N-8 perlu panah kembali di `app-toolbar.tsx`.
- **Nama untuk non-programmer.** "Sources" → "Catalog sources". "Running in the background" dan "Activity" jelas. "Skills & tools" jelas tetapi tersembunyi di bawah "Knowledge". "Items" (35.5b) kabur tanpa konteks; lihat keputusan 6. Sidebar menulis "Search", dialognya "Search chats and memories", bantuan pintasan "Search conversations and memory" (`routes/__root.tsx:66`): satukan jadi "Search chats and memories".

### Bentuk yang diusulkan untuk halaman kerja

Usul segmen Tasks di bawah, dan keputusan 2 di §5, **digantikan** keputusan pemilik 2026-12-24 (§7).

- **Inbox:** tetap satu daftar, keputusan di atas, jawaban inline. Bukan halaman rincian, jadi tidak perlu kolom 720 px. N-5: "Updates" menampilkan 5 baris + "Show all".
- **Tasks:** segmen Scheduled / Reminders / Workflows / Activity **tetap**. Keempatnya daftar setara yang sering dipindai; menumpuknya jadi satu halaman panjang (N-4) atau empat baris sidebar akan memperburuk. Yang diubah: satu jejak (N-2), "New ..." di akhir daftar (N-7), saringan dan gulir pulih (N-9).

## 3. Peta tumpang tindih

| Isi | Muncul di | Rumah tunggal yang diusulkan | Tempat lain |
|---|---|---|---|
| Pertanyaan dan izin yang menunggu | Inbox, Activity (Waiting), popover, chat | **Inbox** | Popover: ringkas + tautan. Activity: status saja |
| Item "Needs you" bot | Items, lencana Boss di sidebar, tombol toolbar (35.5b). Tidak di Inbox/popover | Dijawab di **Items**, didaftar juga di **Inbox** | Lencana tetap |
| Persetujuan skill/plugin/tool | Waiting, Inbox (Approve/Reject untuk tool, plugin, MCP) | **Waiting** (rincian lengkap) | Inbox: baris + tautan yang benar; tombol inline boleh tetap |
| Kerja sedang berjalan | Inbox "Running in the background", Activity (Running), popover, Items (Working) | **Activity** | Popover: pandangan cepat. Items: per Team. Inbox: hapus |
| Riwayat selesai/gagal | Activity, Inbox "Updates", Items (Done) | **Activity** | "Updates" hanya kabar yang perlu diketahui pemilik |
| Skill/plugin terpasang | Installed, "Installed from the catalog" | **Installed** | Hapus daftar kedua |

Apakah empat permukaan bisa disatukan? Tidak seluruhnya. Inbox menjawab "apa yang butuh saya", Activity "apa yang dikerjakan dan hasilnya", popover pintasan dari chat, Items "topik yang sedang dikerjakan satu Team". Yang perlu disatukan hanya daftar gandanya di tabel atas.

Knowledge dibanding Settings (hanya untuk tumpang tindih): pengaturan memori ada di Settings (Memory upkeep, Learning, Memory per bot), isi memori di Knowledge. Instruksi proyek ada di Settings › Access. Kartu Tools punya "Manage connectors" ke Settings › Access. Pembagian "isi di Knowledge, aturan di Settings" sudah masuk akal; satu-satunya yang menyimpang adalah auto-approve di Sources. Komponen daftar plugin terpasang tinggal di `components/settings/` tetapi dipakai oleh Knowledge (`components/knowledge/skills-tab.tsx:297`); itu soal berkas, bukan tampilan.

## 4. Usulan irisan kerja

Urut dari manfaat paling terasa.

| # | Irisan | Berkas | Ukuran | Kemungkinan bentrok |
|---|---|---|---|---|
| 1 | Perbaiki tautan tinjau Inbox ke Waiting | `components/inbox-page.tsx`, tesnya | K | Tidak ada yang diketahui |
| 2 | Item "Needs you" masuk Inbox dan popover | `services/agent/routers/inbox.py`, `components/inbox-page.tsx`, `lib/cross-team-signals.ts`, `components/bots/cross-team-activity-popover.tsx` | S | 35.5b (harus merge dulu); 35.8c menambah kartu usulan bot yang juga perlu masuk Inbox; 39 (orkestrasi) menambah gate |
| 3 | Knowledge tanpa tab: Memory dan Skills & tools | `routes/knowledge.tsx`, `routes/skills-tools.tsx`, `components/app-sidebar.tsx`, `components/knowledge/*` | B | 36 (galeri Artifacts di Knowledge; 36.0c menerjemahkan sidebar; 36.6 checklist di sidebar); 35.5b menyentuh daftar sidebar |
| 4 | Jejak posisi + hapus judul ganda di Tasks dan Knowledge | `components/app-toolbar.tsx`, `routes/tasks.tsx`, `components/tasks/*-tab.tsx` | S | 36.0a memakai pola jejak di Settings: pakai komponen yang sama, kerjakan sesudahnya; 36.0b (i18n) menyentuh teks yang sama |
| 5 | Peringatan perubahan belum disimpan; saringan dan gulir pulih | `components/tasks/workflows-tab.tsx`, `jobs-tab.tsx`, `activity-tab.tsx`, `routes/knowledge.tsx` | S | Irisan 3 dan 4 (berkas sama) |
| 6 | Seragamkan "New ..." dan "Delete" | `reminders-tab.tsx`, `memory-tab.tsx`, `skills-tab.tsx`, `workflows-tab.tsx` | K | Irisan 3 |
| 7 | Hapus daftar ganda dan bagian "Running" di Inbox | `inbox-page.tsx`, `catalog-tab.tsx` | K | 38 (katalog MCP) berdekatan |
| 8 | Hasil Search menunjuk memorinya | `components/chat-history-search-modal.tsx`, `memory-tab.tsx` | K | Tidak ada yang diketahui |

37 (mesin CLI) tidak terlihat menyentuh berkas di atas.

## 5. Keputusan untuk pemilik

Patokan `D:/Obsidian-Vaults/mockup-works-unified.html` menggambar sidebar New chat, Search, Inbox, Knowledge, Tasks di atas daftar bot; isi halamannya tidak digambar.

1. **Knowledge dan Skills & tools.** (a) Dua baris sidebar "Memory" dan "Skills & tools", tanpa tab. **(Disarankan)** Memenuhi N-3 dan N-1. Berbeda dari mockup vault (baris "Knowledge" diganti dua baris) dan membatalkan keputusan KT-10. (b) Baris "Knowledge" tetap, tab atas tetap, hanya tab kedua dihapus: lebih kecil, tetapi melanggar N-3.
2. **Tasks.** (a) Segmen tetap sebagai pengecualian N-3, dicatat di Lampiran A. **(Disarankan)** (b) Pindahkan ke baris sidebar.
3. **Item "Needs you".** (a) Didaftar di Inbox, dijawab di sana atau di Items. **(Disarankan)** (b) Tetap hanya di Items.
4. **Bagian "Running in the background" di Inbox.** (a) Hapus; Activity rumahnya. **(Disarankan)** (b) Pertahankan.
5. **Sources.** (a) Subhalaman di akhir Catalog. **(Disarankan)** (b) Pindah ke Settings; perlu dikoordinasikan dengan audit Settings.
6. **Nama "Items".** (a) Pertahankan, karena sudah disetujui di mockup Tim Bot. **(Disarankan)** (b) "Team to-dos".

## 6. Bukti

| Masalah | Bukti |
|---|---|
| Tautan tinjau skill/tool ke Installed | `components/inbox-page.tsx:27` mengirim `knowledge`+`skills` ke `/skills-tools?tab=installed`; `services/agent/routers/inbox.py:41` (tool), `:245` (skill); `ProposalCard` dan `WaitingCard` hanya dipakai `components/knowledge/waiting-tab.tsx:56-58`; `components/knowledge/tools-section.tsx:184` |
| Item bot tidak di Inbox/popover | 35.5b: `services/agent/routers/inbox.py` tidak memuat `bot_item` dan tidak diubah cabang itu; popover hanya memakai inbox + activity (`lib/cross-team-signals.ts:779-799`); hitungan hanya di `components/bots/bot-items-board.tsx:31-42` |
| Tab bertumpuk | `routes/knowledge.tsx:19-24, 50-71, 81-93` |
| Judul ganda | `components/knowledge/memory-tab.tsx:165,184`; `components/tasks/jobs-tab.tsx:299`; `reminders-tab.tsx:153`; `workflows-tab.tsx:170`; `activity-tab.tsx:187`; `log-tabs.tsx:86` |
| Dua kotak cari | `routes/knowledge.tsx:62`; `components/knowledge/tools-card.tsx:123`; screenshot `docs/design/screenshots/fase-32-7-sapuan-teks/layar-skills-light-1280.png` |
| Empat tombol per skill, daftar tak dibatasi | `components/knowledge/skills-tab.tsx:130-158, 275-300` |
| Delete sejajar aksi lain | `memory-tab.tsx:102-104`; `skills-tab.tsx:130-158`; `reminders-tab.tsx:136-146`; `workflows-tab.tsx:206-215` |
| Posisi "New ..." berbeda | `reminders-tab.tsx:154-170` (atas); `jobs-tab.tsx:389-393`, `workflows-tab.tsx:224` (bawah) |
| Form jadwal di bawah daftar | `jobs-tab.tsx:396` |
| "Close" tanpa peringatan | `workflows-tab.tsx:173-182` |
| Waiting hanya bisa dibuka di percakapan | `activity-tab.tsx:99-118, 154-163`; screenshot `fase-29-2-kontrol-pilihan/ctl-activity-light-720.png` |
| Inbox: tiga bagian | `components/inbox-page.tsx:175-215` |
| Popover | `components/bots/cross-team-activity-popover.tsx:113-145, 291-334` |
| Daftar ganda katalog | `components/knowledge/catalog-tab.tsx:512-524`; Sources `:285-400, 530-547` |
| Search kehilangan konteks | `components/chat-history-search-modal.tsx:202-205, 243, 289` |

### Tidak diperiksa

- Aplikasi tidak dijalankan (Electron dilarang untuk tugas ini). Keyboard, fokus, pemulihan gulir, dan posisi form jadwal dinilai dari kode saja.
- Screenshot yang dipakai berasal dari fase lama; sidebarnya masih menulis "Bots". Hanya beberapa yang dibuka; tidak ada screenshot Items atau popover yang dilihat.
- Mockup vault hanya dicari teks sidebarnya, tidak dirender.
- Chat, panel inspector, tab Browser/Terminal/Files, modal buat Team/Bot, dan dialog pintasan tidak diaudit rinci: bukan halaman sidebar.
- Settings tidak diaudit.

## 7. Rencana irisan tanpa tombol tab (pemilik 2026-12-24)

Keputusan:

1. Tombol tab atau segmen untuk berpindah halaman dihapus di seluruh Works.
2. Tombol segmen untuk memilih nilai (Theme, Answer style, Permission mode, dan sejenisnya) diganti menu pilihan: satu tombol berisi nilai sekarang.
3. Pilihan Source / Preview / Table di tab berkas memakai menu.
4. Tetap: pemilih kanal di Recents (36.0f) dan bilah tab workspace (tab chat, terminal, browser).
5. Tasks menjadi satu halaman. Ini menggantikan keputusan 2 di §5.
6. Kunci API tiap provider pindah ke halaman provider; Google menjadi pane sendiri di Settings.

Acuan: [mockup-tasks-memory-skills-tanpa-tab.html](mockup-tasks-memory-skills-tanpa-tab.html), [mockup-settings-tanpa-tab.html](mockup-settings-tanpa-tab.html). Untuk Memory dan Skills & tools, [mockup-memory-skills.html](mockup-memory-skills.html) tetap acuan rinci (alamat lama, fungsi lama); mockup baru hanya menyamakan gaya.

Urutan T1 → T6. Path relatif terhadap `apps/ui/src/`. Daftar berkas adalah perkiraan. Ukuran: K kecil, S sedang, B besar. Bukti tiap irisan: Vitest yang ditulis lebih dulu dan gagal sebelum perubahan (`--maxWorkers=2`), typecheck, lint, dan screenshot terang + gelap (1280 dan 720) di `docs/design/screenshots/<slug>/` untuk persetujuan pemilik sebelum merge.

| Irisan | Isi | Berkas yang diperkirakan | Bukti | Ukuran |
|---|---|---|---|---|
| T1 Teams & bots (selesai 2026-12-24) | Segmen "Team settings view" hilang; navigasi lewat baris dan jejak | `components/settings/team-section.tsx`, `bots-section.tsx`, `team-controls.tsx`, `routes/settings.tsx`, tesnya | Vitest: tidak ada segmen perpindahan, tiap tujuan terbuka dari baris; screenshot daftar dan rincian | S |
| T2 Memory dan Skills & tools | Dua baris sidebar, tanpa tab; bagian Waiting, Catalog, Catalog sources | `routes/knowledge.tsx`, `routes/skills-tools.tsx`, `components/app-sidebar.tsx`, `components/knowledge/*`, `components/inbox-page.tsx` (tautan), tesnya | Vitest: dua baris sidebar, tautan lama dialihkan, tidak ada tab; screenshot Memory, Skills & tools, Catalog | B |
| T3 Tasks | Satu halaman: Scheduled, Reminders, Workflows, Activity, Audit log (Developer mode); rincian sebagai halaman berjejak | `routes/tasks.tsx`, `components/tasks/*`, `routes/tabs-toolbar.test.tsx` | Vitest: semua bagian di satu halaman, tautan lama tetap membuka bagiannya, peringatan perubahan belum disimpan; screenshot halaman dan satu rincian | B |
| T4 Models & keys dan Google | Segmen "Models and keys" hilang; kunci di halaman provider; pane Google | `routes/settings.tsx`, `components/settings/providers-section.tsx`, `keys-section.tsx`, `google-section.tsx`, `settings-panes.test.tsx` | Vitest: kunci tampil di halaman provider dan tidak pernah ditampilkan ulang, `?section=keys` dan `seg=` lama dialihkan; screenshot pane, halaman provider, Google | B |
| T5 Subagents, New team, New bot | Segmen "Subagents view" dan "How to create" hilang; pilihan lewat baris di jendela | `components/settings/subagents-section.tsx`, `components/bots/create-team-modal.tsx`, `create-bot-modal.tsx`, tesnya | Vitest: tiap cara membuat tetap bisa dicapai dan Back kembali; screenshot Subagents dan kedua jendela | S |
| T6 Menu pilihan nilai di semua halaman | Semua segmen pemilih nilai dan saringan menjadi `components/ui/select`; varian `SegmentedControl` yang tidak terpakai dihapus (varian `underline` tetap untuk Recents) | `components/settings/{appearance,chat,approvals,browser,external-agents,access,usage,providers}-section.tsx`, `learning-card.tsx`, `progress-updates.tsx`, `components/style-dashboard.tsx`, `chat-file-preview-panel.tsx`, `chat-artifact-action.tsx`, `chat-calc-tools.tsx`, `question-card/rule-panel.tsx`, `ui/segmented-control.tsx`, `apps/desktop/test/29-2-kontrol-pilihan-interaksi.mjs` | Vitest: nilai tersimpan lewat menu, keyboard jalan, `SegmentedControl` hanya diimpor Recents; screenshot Appearance, Chat, tab berkas, kartu izin | B |

Bagian Teams & bots dari T6 selesai lebih dulu (2026-12-24, revisi pemilik): Answer style dan Permission mode di halaman Team dan Bot sudah menjadi `components/ui/select`. Jendela New team dan New bot tetap di T5; segmen halaman lain tetap di T6.

Keputusan pemilik untuk T6 (2026-12-24), tentang dua pemilih yang berpindah isi di dalam satu kartu:

1. Tab lembar Excel pada pratinjau spreadsheet (`components/chat-office-preview.tsx`) tetap.
2. "Compare versions" di jendela sempit (`components/chat-branch-controls.tsx`) menampilkan kedua versi bersusun, tanpa tab.
