# Audit UI/UX Works: laporan temuan (2026-10-31)

Laporan ini baru berisi **temuan**, belum rencana eksekusi. Isinya mencakup Works 1.9.4 (`main` 6fd7470) dan branch lokal `docs-c19-34-35`, beserta enam foto dari pemilik.

**Sumber bukti:**
- Pembacaan kode `apps/ui` dan `services/agent`.
- Pratinjau dengan data terpisah (`.preview-data`, bukan DB nyata), dark 1280 px.
- Foto pemilik.

**Batas audit:** data pratinjau tipis (tanpa server MCP, percakapan, atau katalog). Screenshot otomatis pratinjau juga gagal setelah layar Settings. Karena itu temuan visual di layar berdata banyak mengandalkan foto Anda dan kode. Tema light belum diperiksa secara visual. Temuan yang belum terbukti diberi tanda **(perlu verifikasi)**.

**Tingkat:**
- **P1** = bug atau alur yang menghambat.
- **P2** = UX buruk yang terasa.
- **P3** = konsistensi atau polish.

**Kolom "14b":** sudah tercakup sub-fase 14b mana, atau **Baru** bila belum ada di rencana mana pun.

---

## Status @54ea008 (validasi ulang 2026-10-31, sesi e213419e)
**Cara validasi:** `git diff --stat 6fd7470 origin/main` atas semua berkas yang dikutip laporan. Hanya dua berkas yang berubah: `components/settings/subagents-section.tsx` (+294) dan `services/agent/subagents.py` (+33). Berkas lain tidak tersentuh, jadi `file:line`-nya tetap dan temuannya **masih ada**. Rilis 1.9.5–1.9.7 tidak memperbaiki temuan mana pun.

| ID | Status @54ea008 |
|---|---|
| C3.1 | Masih ada (`subagents-section.tsx:222-230`). Ada **instans baru** di SkillPicker 1.9.6 (`:110-118`) |
| C3.2 | Masih ada; pola `Checkbox` sekarang di `components/kit.tsx:71-72` |
| C3.3 | Masih ada (`subagents.py:91`) |
| D1 | Masih ada, dan bertambah berat karena SkillPicker 1.9.6 juga tanpa pencarian |
| D6 | **Dicoret.** TIDAK TERBUKTI: kotak "Search memories" sudah ada (`knowledge/memory-tab.tsx:213-226`) |
| Lainnya | Masih ada (berkas tidak berubah) |

**Keputusan pemilik (2026-10-31):**
- Fase A, B, C, E, F, H disetujui semua.
- Fase D disetujui, D6 dicoret.
- G1 dan G3 dikerjakan sebagai patch backend setelah rencana Fase 21 disetujui. G2 dan G4 masuk 14b.2.
- Rencana eksekusi ada di `C:\Users\user\.claude\plans\pasted-content-id-bb61-lanjutkan-fase-zippy-engelbart.md`.

**Irisan dengan Fase 21 (audit backend):**
- G3/B4 ↔ A-L3-06: model judul dikunci, TERKONFIRMASI.
- G1 ↔ C-F2: teks kanal menjadi fakta pengguna.
- C3.3 ↔ L1-07: string Indonesia tampil ke pengguna.
- F6/C3.5 ↔ B-F1 (Tinggi): subagen melewati kartu persetujuan. UI subagen menunggu perbaikan ini.

---

## 0. Kategorisasi audit (urutan pengerjaan)

| Fase | Cakupan |
|---|---|
| A | Fondasi visual: token, tipografi, warna dan kontras, radius, spasi, ikon, motion |
| B | Shell dan navigasi: sidebar aplikasi, riwayat chat, toolbar, shortcut |
| C | Settings, per pane (15 pane) |
| D | Pencarian dan filter lintas halaman |
| E | Inbox, Knowledge, Tasks |
| F | Kolom chat: pesan, composer, blok konten, artifact, widget, tool/plugin, subagen |
| G | Kanal remote dan riwayat per kanal |
| H | State dan feedback, aksesibilitas, krom desktop |

---

## Fase A. Fondasi visual

| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| A1 | P2 | **Skala tipografi hampir tidak dipakai.** Token `--text-footnote/callout/body/...` hanya muncul 15 kali. Utilitas Tailwind mentah `text-xs` muncul 400 kali dan `text-sm` 285 kali. Akibatnya ukuran label, hint, dan badge berbeda antar layar, sehingga hierarki tidak bisa ditebak. | `grep` di `apps/ui/src` | 14b.6 (perluas: migrasi menyeluruh + aturan lint) |
| A2 | P2 | **Radius tidak konsisten dengan §2.4.** Aturannya: kontrol 6, kartu 10, dialog 12. Di kode `rounded-lg` (10 px) dipakai 143 kali termasuk untuk tombol dan input, `rounded-xl` 48 kali, `rounded-2xl`/`3xl` 7 kali. Blok chat memakai campuran lg/xl/2xl dalam satu komponen (misalnya `chat-artifact-diagram`). | `grep rounded-*` | 14b.6 |
| A3 | P2 | **Nama permukaan lama masih dipakai bersama token baru:** `bg-card` 62, `bg-secondary` 67, `bg-muted` 11, berdampingan dengan `bg-surface`/`surface-2`. Tidak jelas mana tingkat 2 dan mana tingkat 3, sehingga elevasi kartu di dalam kartu tampak rata atau terlalu kontras. | `grep` | 14b.6 |
| A4 | P3 | `font-bold` dan `font-semibold` tersebar (KPI, quiz, dan lainnya), padahal tipografi Works hanya memakai 400/600. | `chat-artifact-kpi-card`, `chat-artifact-quiz` | 14b.6 |
| A5 | P2 | **Shadow pada kartu di dalam chat:** `shadow-lg` di kartu `ask_user` dan opsinya. Aturan §2.4: kartu tanpa shadow, hanya dua token shadow. | `chat-ask-user-question.tsx:76,159` | Baru (masuk 14b.10) |
| A6 | P3 | **Motion framer memakai durasi lepas** (0.28/0.35 s dan ease kustom), bukan token 150/250. | `chat-segment-list.tsx:173` dll. | 14b.8 |
| A7 | P3 | **Label grup riwayat memakai `font-mono uppercase tracking-wider`** ("TODAY", "YESTERDAY"). Ini bertentangan dengan sentence case dan Inter, dan terlihat seperti kode, bukan judul grup. | `chat-history-sidebar.tsx:408,418`; foto 3 | 14b.2 |
| A8 | P2 | **Satu pill per status menumpuk:** "Approved", "Connected", "Ask every time", "Needs sign-in" muncul empat pill sejajar dengan tiga warna. Badge selalu `rounded-full text-xs font-medium` dengan tint, sehingga semuanya berbobot sama dan tidak ada yang paling penting. | foto 5, 6; `kit.tsx:66` | Baru |

## Fase B. Shell dan navigasi

| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| B1 | P2 | **Dua sidebar kiri di Chat** (aplikasi + riwayat) dan **dua sidebar kiri di Settings** (aplikasi + daftar pane). Akibatnya kolom konten Settings tinggal ±60% lebar, dan jarak kosong di kiri konten besar (foto 1, 5). | `routes/settings.tsx:83`; foto 1/5 | 14b.2 + 14b.4 (Settings modal) |
| B2 | P2 | **Konten Settings `max-w-3xl mx-auto`** di kolom yang lebar membuat celah kosong ±220 px antara daftar pane dan kartu, dan sisi kanan kosong. Tabel tool di Subagents justru butuh ruang. | `settings.tsx:105`; foto 1 | 14b.4 |
| B3 | P2 | **Riwayat: tombol tutup sidebar (`PanelLeftClose`) tampil dengan kotak aksen terang**, lebih menonjol dari "New chat". Tombol New chat (ikon pena) tanpa label. | foto 3; `chat-history-sidebar.tsx:348,366` | 14b.2 |
| B4 | P2 | **Riwayat penuh percakapan kosong bernama sama** ("New chat" ×5, "Sapaan Awal" ×3). Tidak ada pembersihan percakapan kosong, dan tidak ada judul pengganti dari isi pesan pertama. | foto 3 | Baru (lihat G3) |
| B5 | P3 | **Lingkaran status kosong di setiap baris idle** menambah noise. Titik sebaiknya hanya muncul untuk generating, awaiting input, atau unread. | foto 3; `ConversationStatusDot` | 14b.2 |
| B6 | P3 | **Dua jalan pencarian riwayat:** kotak "Search conversations" di sidebar dan modal Ctrl+K, dengan perilaku berbeda. | `chat-history-sidebar.tsx`, `chat-history-search-modal.tsx` | 14b.2 (satukan) |
| B7 | P3 | **"Archived conversations" dan sakelar Incognito menempati dasar riwayat permanen.** Incognito lebih cocok di composer atau menu New chat. | foto 3 | 14b.2/14b.3 |

## Fase C. Settings (per pane)

### C-umum
| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| C0.1 | P1 | **Tidak ada pemilih folder/berkas di seluruh aplikasi.** Semua jalur diketik manual: Access "Folder path", Setup wizard, Plugins (folder/zip), Skills (folder/zip), Developer (folder tool), dan izin folder job di Tasks. `preload.cjs` belum mengekspos `dialog.showOpenDialog`. | `access-section.tsx:54`, `setup-page.tsx:92`, `plugins-section.tsx:125`, `skills-tab.tsx:227`, `developer-section.tsx:175`, `job-permissions.tsx:54,57`; foto 4 | **Baru** (permintaan #5) |
| C0.2 | P2 | **Pane panjang tanpa navigasi dalam pane.** Models & keys, Access, Subagents, dan Developer bergulir sangat jauh, tanpa daftar isi atau anchor dan tanpa kartu yang bisa dilipat. | foto 1, 2, 5 | Baru |
| C0.3 | P2 | **Simpan eksplisit tersebar** ("Save order", "Save value", "Save" per kartu) tanpa penanda perubahan belum disimpan. Meninggalkan pane membuang draft tanpa peringatan. | `providers-section.tsx:408` | Baru |
| C0.4 | P3 | **Kalimat hint yang sama diulang di setiap blok** ("The first model is used; ..." ×4, "Risk: medium. MCP server over ..." di setiap server). | foto 2, 5 | Baru |

### C-Models & keys (foto 2)
| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| C1.1 | P2 | **Urutan model memakai tombol panah naik/turun + "Save order".** Pindah dari posisi 7 ke 1 butuh 6 klik + simpan. **Usulan:** drag-and-drop dengan pegangan (grip) dan dukungan keyboard (Space ambil, panah pindah, Space lepas, sesuai pola dnd aksesibel), simpan otomatis dengan toast Undo. | `providers-section.tsx:351-417` | **Baru** (permintaan #1) |
| C1.2 | P2 | **"Add a model…" berupa `<select>` bawaan** dengan ratusan model OpenRouter, tanpa pencarian, ditambah tombol "Add" terpisah (2 langkah). **Usulan:** combobox dengan pencarian, lalu pilih langsung menambah. | `providers-section.tsx:386-404` | Baru |
| C1.3 | P3 | **Baris model setinggi ±56 px dengan latar penuh.** Lencana "No price set" hampir ada di semua baris dan tidak bisa ditindaklanjuti dari sana. | foto 2 | Baru |
| C1.4 | P3 | **Tiga tombol secondary sejajar dengan bobot sama** (Add, Order by cost, Save order). "Order by cost" sebaiknya masuk menu ⋯. | foto 2 | Baru |

### C-Access (foto 4, 5, 6)
| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| C2.1 | P1 | **Kolom "Variable" dan "Value" tidak sejajar.** Akar masalah: form memakai `sm:items-end`, dan Field "Value" memuat hint dua baris di bawah input, sehingga input Value terdorong ke atas dan labelnya melayang. | `access-section.tsx:195-212`; foto 5 | **Baru** (permintaan #6) |
| C2.2 | P1 | **Editor env generik untuk semua server.** Placeholder selalu "SERVICE_TOKEN", termasuk untuk google-workspace yang butuh `GOOGLE_OAUTH_CLIENT_ID/SECRET` (nama variabelnya justru ditulis di kalimat risiko). Pengguna harus menebak nama variabel. Editor juga tampil terbuka di setiap server walau server tidak butuh env. **Usulan:** satu baris per variabel yang dideklarasikan (nama tetap, status "Set/Missing", tombol Set…/Replace…/Remove dalam dialog kecil); variabel bebas hanya lewat "Add variable…" yang terlipat. | `access-section.tsx:205-209`; foto 6 | **Baru** (permintaan #7) |
| C2.3 | P2 | **Kartu server MCP terlalu tinggi** (±300 px per server). Puluhan server berarti gulir sangat panjang. **Usulan:** daftar ringkas (nama, titik status, satu lencana paling penting) dengan detail di sheet/inspector, plus pencarian dan filter (Connected / Needs sign-in / Error / Pending). | foto 5, 6 | Baru (D) |
| C2.4 | P3 | **Folder "Read only" memakai lencana hijau** (warna sukses), padahal itu batasan, bukan keberhasilan. | foto 4 | Baru |
| C2.5 | P3 | **Tombol "Allow folder" primary tampak nonaktif dan pudar** sebelum ada input, padahal itu satu-satunya aksi utama pane. | foto 4 | Baru (selesai lewat C0.1) |

### C-Subagents (foto 1)
| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| C3.1 | P1 | **Nama tool panjang menabrak kolom sebelah** (`get_drive_file_download_url` menimpa `get_drive_shareable_link`). Penyebabnya span `font-mono` tanpa `break-all`/`truncate` di grid dua kolom. | `subagents-section.tsx:222-230`; foto 1 | **Baru** (bug) |
| C3.2 | P1 | **Checkbox tidak sejajar dengan namanya.** `Checkbox` memakai `items-center` untuk label tiga baris (nama + lencana + deskripsi). | `kit.tsx:72`; foto 1 | Baru (bug) |
| C3.3 | P1 | **Teks bahasa Indonesia tampil ke pengguna:** "Tool MCP dari server deepwiki." Kalimat ini dibuat backend. Kalau `server` kosong, hasilnya "dari server ?.". | `services/agent/subagents.py:91`; foto 1 | Baru (bug, §9) |
| C3.4 | P2 | **Ratusan tool dalam satu daftar datar** tanpa pencarian, tanpa pengelompokan per server, dan tanpa "pilih semua di server ini". Prefiks `google_workspace__` diulang di setiap baris dan "needs approval" ada di hampir setiap baris. **Usulan:** grup terlipat per sumber (Built-in, tiap MCP server, Plugin) dengan hitungan "3 of 42 selected", kotak cari + filter (Read / Exec / Needs approval), nama tanpa prefiks, dan deskripsi dari server. | foto 1 | Baru (D) |
| C3.5 | P2 | **Profil subagen tanpa identitas visual** (ikon/warna/avatar). | — | 14b.4/14b.5 (Bagian F: kolom `icon`/`tint`) + permintaan #3 |

### C-pane lain (dari kode)
| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| C4.1 | P2 | **Kunci API dan ref kunci masih berbentuk teks** ("env:GROQ_API_KEY", "secret:groq_key_3", banyak per baris di textarea). Pola ini sulit dipahami pengguna biasa. **Usulan:** daftar kunci dengan tombol "Add key…" (tempel nilai, tersimpan sebagai secret), ref env hanya di mode Developer. | `providers-section.tsx:78-81` | Baru (permintaan #7) |
| C4.2 | P2 | **Pola regex mentah sebagai input pengguna** (aturan persetujuan `^git (status|diff)`, pola shell job `^mkdir `). **Usulan:** pembuat aturan ("Command starts with / contains / exactly") dengan pratinjau kecocokan; regex hanya di mode lanjutan. | `approvals-section.tsx:78`, `job-permissions.tsx:69` | Baru |
| C4.3 | P3 | **14 `<select>` bawaan di Settings** dengan gaya Windows, tidak serupa kontrol lain (panah, tinggi, dropdown hitam). | `grep <select` | 14b.6 |
| C4.4 | P3 | **Daftar tool muncul di empat tempat dengan tampilan berbeda:** Developer › Tools, Knowledge › Tools, Access › MCP, dan Subagents › tool picker. | — | 14b.11 (Skills & tools) |

## Fase D. Pencarian dan filter (permintaan pemilik)

Input pencarian yang ada saat ini hanya empat: arsip chat, tabel artifact, code block, dan filter Activity. **Tidak ada satu pun di Settings atau Knowledge.**

| ID | Tk | Layar | Isi (perkiraan) | Usulan |
|---|---|---|---|---|
| D1 | P1 | Settings › Subagents › tool picker | 100+ tool | Cari + filter tingkat (Read/Exec/Approval) + grup per server |
| D2 | P1 | Knowledge › Catalog | 83+ item, terus bertambah | Cari + filter jenis (Skill/MCP/Plugin), status (Installed/Available/Rejected), kategori, sumber |
| D3 | P2 | Settings › Access › MCP servers | puluhan | Cari + filter status (Connected/Needs sign-in/Error/Pending approval) |
| D4 | P2 | Knowledge › Skills, Settings › Plugins & skills | puluhan | Cari + filter (Enabled/Disabled/Tampered, sumber) |
| D5 | P2 | Models & keys › Add a model | ratusan | Combobox dengan pencarian (C1.2) + filter Free/Paid/Vision |
| D6 | P2 | Knowledge › Memory | ratusan | Cari teks + filter jenis (sudah ada filter jenis; tambah kotak cari) **(perlu verifikasi)** |
| D7 | P3 | Approvals rules, Browser sites, Vault, Webhooks, Tool hooks | belasan | Cari ringan bila > 10 baris |
| D8 | P3 | Tasks › Jobs / Workflows / Reminders | belasan–puluhan | Cari + filter status (Active/Paused/Failed) |
| D9 | P2 | Settings (global) | 15 pane, ratusan opsi | **Kotak "Search settings"** di atas daftar pane, yang melompat ke kartu/opsi (pola System Settings) |

Pola satu komponen: `ListToolbar` (kotak cari + segmented/menu filter + hitungan "12 of 83"), dipakai ulang di semua layar di atas.

## Fase E. Inbox, Knowledge, Tasks

| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| E1 | P3 | **Knowledge memuat 4 tab** (Memory, Skills, Catalog, Search). Search adalah alat, bukan data, dan bisa menjadi kotak cari global di toolbar. Tools ada di bagian lain (`tools-section.tsx`). | `routes/knowledge.tsx:10-13` | 14b.11 |
| E2 | P2 | **Tasks memuat 6 tab dalam satu segmented control** (Scheduled, Reminders, Workflows, Activity, Notifications, Audit log). §4 membatasi segmented control sampai 5 pilihan. Notifications dan Audit log adalah log, bukan tugas. | `routes/tasks.tsx:11-16` | 14b.11 |
| E3 | P3 | **Form tambah (Memory, Job, Skill) tampil terbuka di atas daftar**, sehingga daftarnya terdorong ke bawah. | `memory-tab.tsx:131`, `jobs-tab.tsx:166` | Baru |
| E4 | P3 | **Placeholder contoh berbahasa Inggris campur gaya** ("e.g. invoice, flight, recipe"). §9 menyarankan contoh nyata tanpa "e.g.". | `search-tab.tsx:34`, `log-tabs.tsx:115` | 14b.6 |

## Fase F. Kolom chat

| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| F1 | P2 | **Blok konten tidak punya "kerangka" bersama.** Code block, diagram, tabel, KPI, quiz, calc, action, ask_user, todo, dan goal masing-masing memilih radius (lg/xl/2xl), latar (`bg-card`/`bg-background`/`bg-secondary`), ukuran judul (`text-sm`/`text-base`/`text-xl`/`text-2xl`), dan berat huruf sendiri. **Usulan:** satu `ChatBlock` (header 32 px: ikon 14 + judul `callout` 600 + aksi ikon di kanan; tubuh; footer opsional) dengan radius kartu 10, latar `surface`, tanpa shadow. | tally per berkas | **Baru** (permintaan #2) → 14b.10 |
| F2 | P2 | **Hierarki blok bersaing dengan jawaban.** Judul KPI `text-xl font-bold` dan quiz `text-2xl` lebih besar dari heading jawaban. Aturannya: blok tidak boleh lebih besar dari teks jawaban, dan baris aktivitas lebih kecil lagi (sesuai keputusan 14b.9). | `chat-artifact-kpi-card`, `chat-artifact-quiz` | Baru → 14b.10 |
| F3 | P2 | **Kartu `ask_user` memakai `border-emphasis` + `shadow-lg` + latar `bg-card`** sehingga terlihat seperti dialog melayang di tengah percakapan. Opsi berupa tombol bayangan setinggi 44 px. | `chat-ask-user-question.tsx:76,159` | Baru → 14b.10 |
| F4 | P2 | **ASCII art dan diagram teks:** ada perbaikan otomatis (`ascii_repair.py`) dan deteksi di code block. **TIDAK TERBUKTI (pratinjau 2026-10-31).** Blok yang terdeteksi sebagai diagram memakai font "Works Diagram Mono" dengan `font-variant-ligatures: none` (computed style), dan `--->`/`===>` tampil utuh. Lebarnya juga aman (`overflow-x: auto`). Dugaan berbasis kode bahwa ligatur JetBrains Mono ikut aktif ternyata keliru, karena jalur diagram memakai font sendiri. | `chat-code-block.tsx`, `lib/text-table.ts` | Baru |
| F5 | P2 | **Mermaid:** kontrol diagram (zoom/salin/ulang/perbaiki) ada, tetapi `bg-background` di dalam kartu `bg-card` dengan `rounded-2xl` membuat bingkai ganda. Warna node sudah ikut token tema. **TERBUKTI dari kode:** `lineColor: token("--fg-dim")` merujuk variabel yang tidak didefinisikan di `styles.css`, sehingga warna garis jatuh ke bawaan Mermaid (`chat-artifact-diagram.tsx:143-170`). **TERBUKTI VISUAL (pratinjau dark dan light, 1280 px): garis penghubung antar-node tidak tampil sama sekali, hanya mata panah.** Tidak ada `<path>` dengan stroke terlihat di SVG. Naik ke **P1** (diagram tidak terbaca). | `chat-artifact-diagram.tsx` | Baru → 14b.10 |
| F6 | P2 | **Tidak ada tampilan subagen di kolom chat.** Hanya ada di Tasks › Activity. Belum ada avatar, animasi kerja, atau log langkah. | `grep subagent` di components | 14b.5/14b.9 Bagian F + **permintaan #3** (avatar profil + animasi "bekerja") |
| F7 | P2 | **Tool selain web search tidak terlihat saat berjalan.** | `finalize.py:116-129` | 14b.9 (sudah direncanakan) |
| F8 | P3 | **Tombol aksi blok berbeda-beda:** sebagian `IconButton`, sebagian `<button>` mentah (46 berkas di luar `components/ui` memakai `<button>`). | `grep <button` | 14b.6 |
| F9 | P3 | **Plugin/widget pihak ketiga (web-app artifact) belum punya bingkai identitas** ("dari plugin X") dan status sandbox yang konsisten. **TERBUKTI dari kode:** data artifact hanya `{title, content}` tanpa asal plugin; iframe tanpa header identitas (`chat-artifact-webapp.tsx:7,409-441`). | `chat-artifact-webapp.tsx` | Baru |

## Fase G. Kanal remote dan riwayat per kanal (permintaan #4)

| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| G1 | P1 | **Tabel `conversations` tidak menyimpan asal kanal.** Kanal hanya tercatat per giliran di `agent_tasks.channel`. Akibatnya UI tidak bisa memisahkan riwayat WhatsApp, Telegram, Email, dan Desktop. **Usulan backend:** kolom `origin_channel` (migrasi baru, isi ulang dari `agent_tasks` giliran pertama) ditambah field di API daftar percakapan. | `store/schema.sql:11`, `0003_agent_tasks.sql`, `channels.py` | **Baru** |
| G2 | P2 | **Sidebar riwayat dikelompokkan per kanal:** Desktop, WhatsApp, Telegram, Email (juga Scheduler/Webhook bila ada). Tiap grup punya judul + ikon platform kecil + hitungan, bisa dilipat, dipisah garis, dan status lipat diingat. Di dalam grup tetap ada Today/Yesterday. Ikon merek (WhatsApp, Telegram) perlu SVG sendiri karena Lucide tidak menyediakan logo merek; Email memakai `Mail`, Desktop memakai `Monitor`. | permintaan #4 | **Baru** → 14b.2 |
| G3 | P1 | **Percakapan remote tanpa judul.** Judul hanya dibuat pada giliran pertama di jalur `stream_response` (`len(history)==0 and not title`). Dugaan "jalur kanal berbeda" **TIDAK TERBUKTI dari kode**: kanal memakai `_prepare_chat_stream` → `_stream_chat_response` yang sama (`channels.py:62-112`), dan riwayat dimuat dari DB. **Akar yang terbukti:** model judul dikunci `gemini-3.5-flash-lite` dengan `fallback_models=[]`, prompt memaksa bahasa Indonesia, dan galat ditelan (`chat_pipeline/helpers.py:167-200`; Fase 21 A-L3-06). **Uji kanal palsu (2026-10-31; probe `scratchpad/probe_g3_title.py` + `probe_g3_save.py`; `:memory:`, `WORKS_DATA_DIR` sementara, model palsu):**
- Ada empat skenario: desktop baru, Telegram baru, Telegram dengan percakapan yang dibuat `/mode`, dan giliran kedua.
- Pada ketiga percakapan, `_maybe_generate_title` terpanggil tepat sekali. `_maybe_generate_title` yang asli dengan `generate` palsu menyimpan judul di ketiganya.
- **Kesimpulan:** "remote tidak menyimpan judul karena jalurnya" **TIDAK TERBUKTI**. Judul hanya kosong bila panggilan model judul gagal (`raise_on_failure=True`, galat ditelan, log `AUTO-TITLE WARNING`), dan itu berlaku untuk semua kanal.
- Penyebab yang tersisa bersifat lingkungan (kunci/kuota Gemini saat pesan remote masuk, atau model tetap tidak tersedia). Untuk memastikannya perlu log aplikasi nyata, yang tidak dibuka tanpa izin pemilik.
- Perbaikannya tetap sama: model judul lewat role router, cadangan "{Channel} · {sender} · {date}" bila model gagal, dan prompt mengikuti bahasa pengguna. **Usulan:** judul dibuat untuk semua kanal, dengan cadangan "WhatsApp · {nama pengirim} · {tanggal}" bila model gagal. | `chat_pipeline/stream_response.py:815-829`, `channels.py:95-116` | **Baru** |
| G4 | P3 | **Filter cepat di atas riwayat** ("All · Desktop · WhatsApp · Telegram · Email") sebagai alternatif grup, untuk pengguna yang lebih suka satu daftar. | — | Baru |

## Fase H. State, feedback, aksesibilitas, krom desktop

| ID | Tk | Temuan | Bukti | 14b |
|---|---|---|---|---|
| H1 | P2 | **Perubahan belum disimpan tidak ditandai** dan hilang saat pindah pane atau menutup (lihat C0.3). | — | Baru |
| H2 | P2 | **Toast keberhasilan untuk setiap simpan**, tetapi tidak ada Undo untuk operasi yang bisa dibatalkan (hapus model dari peran, hapus nilai env, cabut folder). §6 mengutamakan undo. | `useAction` | Baru |
| H3 | P3 | **Target klik:** pill/badge yang bisa diklik dan ikon 16 px di baris padat (panah urut, ×) berada di batas 24 px. Drag handle baru perlu ≥ 24 px. | foto 2 | 14b.6 |
| H4 | P3 | **Teks pudar untuk aksi utama yang nonaktif** (Allow folder, Save value, Order by cost) di dark mode kontrasnya rendah. Nonaktif boleh redup, tetapi harus jelas kenapa nonaktif (§CDS: hindari tombol nonaktif, beri alasan). | foto 2, 4, 5 | Baru |
| H5 | P3 | **Belum ada loader halaman/splash beranimasi.** | — | 14b.7 |
| H6 | P3 | **Tema light (pratinjau 2026-10-31):** chat, riwayat, Subagents, dan diagram diperiksa di light 1280 px. Tidak ada masalah kontras baru selain F5 (garis Mermaid hilang di kedua tema). **Batasan:** pane browser tidak bisa mengemulasikan 1920 px (diperkecil agar muat). Data pratinjau tanpa server MCP, sehingga C2.1/C2.2/C3.1 tetap bersandar pada foto 5, 6, dan 1. | — | Selesai sebagian |
| H7 | P2 | **Baru (pratinjau 720 px):** daftar 15 pane Settings berubah menjadi strip tab mendatar yang harus digulir. Pane setelah "Access" (Subagents, Developer, Data, Diagnostics) tidak terlihat dan tidak ada petunjuk gulir. Ini menguatkan B1/D9 | `routes/settings.tsx` | 14b.4 (+ D9 di 14b.13) |

**Bukti pratinjau tambahan (2026-10-31, `.preview-data`, dark/light 1280 px dan dark 720 px):**
- A7, B3, B4, B5: terlihat di riwayat (TODAY mono huruf besar, tombol tutup berkotak aksen, "New chat" ×5, titik status di semua baris).
- C3.2: terukur. Label tiga baris `align-items: center`; puncak checkbox 36 px, puncak nama 27 px (meleset 9 px).
- C0.1, C2.5: di Access 720 px, input jalur berupa teks tanpa tombol Browse, dan "Allow folder" pudar.
- Juga terlihat: pill AI "Works" dan tombol like/dislike di tiap jawaban. Keduanya sudah diputuskan dihapus di 14b (D/E3).

---

## Ringkasan prioritas

**P1 (perbaiki dulu, bisa sebelum 14b sebagai rilis patch):**
- C3.1 nama tool bertabrakan.
- C3.2 checkbox tidak sejajar.
- C3.3 teks Indonesia di Subagents.
- C2.1 kolom Variable/Value tidak sejajar.
- C2.2 editor env generik.
- C0.1 tidak ada pemilih folder.
- D1/D2 pencarian di tool picker dan Catalog.
- G1 kanal asal percakapan.
- G3 judul percakapan remote.

**Permintaan pemilik → temuan:**

| # | Permintaan | Temuan |
|---|---|---|
| 1 | Drag and drop urutan model | C1.1 |
| 2 | Audit blok chat | F1–F5, F8, F9 |
| 3 | Avatar/animasi subagen | C3.5, F6 |
| 4 | Riwayat per kanal + judul remote | G1–G4 |
| 5 | Pemilih folder | C0.1 |
| 6 | Kolom tidak sejajar | C2.1 |
| 7 | Variable/key lebih mudah | C2.2, C4.1 |

**Belum terverifikasi** (butuh percakapan uji dan data pratinjau yang lebih lengkap): F4 (ASCII), F5 (warna Mermaid), F9 (bingkai plugin), D6, G3 (akar masalah), tema light.

## Langkah berikut yang diusulkan
1. Pemilik meninjau laporan ini dan menandai temuan yang disetujui, ditunda, atau ditolak.
2. Opus menyusun rencana eksekusi. Usulannya:
   - Rilis patch untuk P1 (Settings dan backend kanal).
   - Sisanya digabung ke sub-fase 14b yang sesuai.
   - Sub-fase 14b baru untuk "pencarian dan filter" (D) dan "Settings yang mudah" (C2.2, C4.1, C4.2, C0.2, C0.3).
3. Sebelum itu, isi `.preview-data` dengan data uji (server MCP palsu, 100 tool, katalog, percakapan per kanal, contoh ASCII/Mermaid/ask_user) agar semua layar bisa difoto light/dark × 720/1280/1920 dan temuan bertanda **(perlu verifikasi)** dipastikan.
