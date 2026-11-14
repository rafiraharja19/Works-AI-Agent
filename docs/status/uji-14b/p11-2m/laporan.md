# 11.2m Audit masukan demo ulang (2026-11-14, gelombang B)

Audit saja: tidak ada kode, mockup, seed, atau gerbang yang diubah. Sumber masukan: [masukan.md](../../../design/foto-11-2-pemilik-b/masukan.md) (7 butir, 6 foto). Brief: `docs/status/penugasan/p11-2m-audit-masukan-b.md`. Keputusan tercatat: `docs/design/rencana-p11-2-perbaikan.md` (P1–P9), `docs/status/perbaikan-pasca-audit-14b.md`, `docs/design/apple-design.md`.

## Cara uji
- Commit dasar `5982bed4` (main, PR 492). Electron nyata lewat `demo-semua.mjs --reset --no-build` dengan data sendiri `D:\VSCode\Works-demo-data-p11-2m` (UI dibangun di worktree ini). Demo milik sesi lain (`...p11-2k-demo-ulang`, proses 21156) dan DB nyata tidak disentuh.
- Data tambahan hanya di folder demo sendiri: satu percakapan `[M] Link tanpa web search` (jawaban berisi tautan markdown, tanpa `web_sources`) untuk meniru foto 1.
- PNG 1280 × 800 terang + gelap lewat CDP (`Emulation.setDeviceMetricsOverride`); tema diganti lewat `localStorage["works.theme"]` + `data-theme`. Jendela asli 1619 × 1029, DPR 1,25 (garis 0,5 px terbaca 0,8 px).
- **Butir 6 tidak bisa dilihat lewat CDP**: tombol jendela digambar OS di atas halaman. PNG-nya (`b6-*`) diambil dengan `PrintWindow` pada jendela asli (1619 × 1029, bukan 1280). Tangkapan layar biasa tidak dipakai karena jendela demo tertutup jendela lain.
- Batas uji: klik OS nyata tidak dipakai. Butir 2 dibuktikan dari umur proses (lihat di sana), bukan dari melihat jendela terminal.

## Ringkasan akar
| Butir | Akar | Berkas |
|---|---|---|
| 1 Sources 0 | Kartu hanya membaca `webSources` dari tool `web_search`. Tautan markdown di teks jawaban (pil favicon) tidak pernah masuk ke sana. `web_search` hanya aktif bila kunci Tavily terisi | `sources-card.tsx:79`, `finalize.py:192`, `stream_response.py:351`, `web_search.py:88` |
| 2 Terminal | `spawn(..., stdio: "ignore")` membuat stdin PowerShell = NUL. PowerShell membaca EOF lalu **keluar sendiri sekitar 1–3 detik** setelah jendela muncul. Tes 11.2i hanya memeriksa proses *ada*, bukan *tetap hidup* | `path-ipc.mjs:57-64`, `p11-2i-folder-terminal-interaksi.mjs:121-128` |
| 3 Jawaban ke kiri | Rail terbuka (≥1280 px) memesan `--insw` = 282 px; kolom gulir diberi padding kanan 306 px dan kolom 768 px dipusatkan di sisa ruang, jadi bergeser 141 px ke kiri **di semua lebar**, walau jendela cukup lebar | `chat.tsx:639,723,792`, `session-rail.tsx:14-20`, `styles.css:1266` |
| 4 Tasks/Knowledge | Keduanya masih memakai `Card` kit yang `@deprecated` (latar `surface`, padding 20, judul 15/600, label 14/600, input 40 px) dan tombol campuran `md` 14 px / `sm` 12 px. Settings sudah pindah ke `PaneCard`/`Row` | `kit.tsx:17-52`, `routes/tasks.tsx`, `routes/knowledge.tsx`, 11 berkas di `components/tasks` + `components/knowledge` |
| 5 Tombol API key | `<Button>` tanpa `size` jatuh ke `md` (32 px, 14 px, `px-3.5`); tombol Settings lain memakai `size="sm"` (28 px, 12 px, `px-2.5`) | `keys-section.tsx:62,65,69,140`, `button.tsx:22-25` |
| 6 Tombol jendela | Strip minimize/maximize/close adalah `titleBarOverlay` asli OS dengan warna tetap (`#fff` / `#1c1c1e`). Backdrop modal (`--overlay`) hanya menggelapkan lapisan web, tidak bisa menutupi strip OS | `theme.mjs:29-31`, `main.mjs:558`, `dialog.tsx:25` |
| 7 Toggle sidebar | `AppToolbar` (non-`bare`) selalu menggambar "Toggle sidebar". Dipakai Inbox, Tasks, Knowledge, Set up, Pair. Chat memakai `bare` (tanpa tombol) | `app-toolbar.tsx:14` |

---

## 1. Sources "0" padahal jawaban memuat tautan (foto 1)
**Keadaan sekarang (terbukti).** Percakapan `[M] Link tanpa web search`: jawaban memuat 3 pil tautan (`[data-inline-link]` = 3), kartu Sources menulis "0 · For latest answer · No sources for this answer". Pembanding `[Demo] Jawaban dengan 5 sumber` (punya `web_sources`): kartu "5", 5 baris, 2 bertanda Official, jawaban tanpa pil. PNG: `b1-1-link-tanpa-websearch-terang`, `b1-2-link-tanpa-websearch-gelap`, `b1-3-demo-5-sumber-gelap`, `b1-4-demo-5-sumber-terang`.

**Alur data.**
- Backend: `finalize.py:192` mengisi `collected_web_sources` **hanya** bila `tool_name == "web_search"`. Frame `done` membawa `web_sources`; klien menyimpannya di `ChatMessage.webSources` (`chat-store.ts:1619,2608`).
- `sources-card.tsx:79`: `sources = answers[current].webSources ?? []`. Tidak ada pembacaan tautan dari teks jawaban.
- Pil favicon di jawaban datang dari renderer markdown (`chat-markdown.tsx` → `inline-link.tsx`), jalur terpisah dari kartu Sources.
- `web_search` hanya ditawarkan ke model bila `tavily_configured()` (kunci `tavily_api_key` di Settings › Models & keys › API keys, atau `.env`). Foto 4 menunjukkan Groq/Anthropic "Not set"; Tavily belum terlihat di foto. **Dugaan kuat:** kunci Tavily belum diisi, model menulis tautan dari ingatannya sendiri (bisa saja tidak valid), kartu 0 memang benar menurut desain. Perlu konfirmasi pemilik (Q1).

**Pengaruh 11.2b (PR 477).** Tidak ada. 11.2b hanya menghapus kotak; pilihan jawaban tetap, bawaan = jawaban terbaru (`sources-card.tsx:55-56`), dan foto 1 memang "For latest answer".

**Konflik.** R-A17 / 14b.5f mendefinisikan Sources = "sumber web dari jawaban terpilih" (hasil pencarian bernomor `[n]`, sitasi dua arah). Menampilkan tautan teks bebas menambah makna baru: pertanyaan Q1.

**Usulan 11.2n — Sources.** Bergantung pada Q1. Berkas: `sources-card.tsx` (+ `source-answer.ts`/util ekstraksi tautan bila opsi 2), `i18n.tsx`, tes `sources-card.test.tsx`, gerbang `sources`. Selesai bila: PNG terang+gelap percakapan tanpa `web_search` sesuai opsi terpilih; percakapan dengan `web_search` tak berubah. Sonnet medium. Boleh paralel.

---

## 2. Tombol terminal tidak membuka terminal (foto 2)
**Keadaan sekarang.** Tombol aktif, tooltip "Open terminal in home" (landing/tanpa folder), `-webkit-app-region: no-drag`, tidak `aria-disabled`, klik tidak memunculkan toast galat. PNG: `b2-0-tombol-terminal-hover-terang`.

**Reproduksi.**
1. Klik (CDP) pada tombol di jendela demo: IPC `desktop:open-terminal` mengembalikan `{pid}` (tanpa galat), tetapi proses PowerShell itu **mati dalam 1–3 detik**: hidup saat dicek 0 dan 0,7 detik, sudah hilang pada 1,4–2,1 detik. `MainWindowHandle` = 0 (jendela milik host terminal).
2. Di luar aplikasi, meniru opsi `spawn` yang sama dengan `node`: `stdio: "ignore"` → keluar kode 0 setelah ±2,5 detik. Di dalam konteks Electron (`ELECTRON_RUN_AS_NODE`, tanpa konsol seperti aplikasi GUI):

| Varian `spawn` | t = 1 s | t = 3 s | t = 6 s |
|---|---|---|---|
| A: `stdio: "ignore"` (kode sekarang) | hidup | **mati** | mati |
| C: `stdio: ["pipe","ignore","ignore"]` | hidup | hidup | hidup |
| D: `cmd /c start "" powershell.exe -NoExit …` (`windowsHide: true`) | hidup | hidup | hidup |

Terminal bawaan OS di mesin ini adalah Windows Terminal (`CASCADIA_HOSTING_WINDOW_CLASS` muncul untuk A, C, D). Jadi untuk A jendela muncul sekejap lalu menutup sendiri: pemilik melihatnya sebagai "tidak terjadi apa-apa". Yang tidak saya lihat langsung: bentuk kedipnya.

**Akar.** `path-ipc.mjs:60`: `stdio: "ignore"` memberi PowerShell stdin NUL. `-NoExit` hanya mencegah keluar setelah `-Command`; ia tetap membaca perintah dari stdin dan keluar saat EOF. Komentar `path-ipc.mjs:55-56` memperbaiki masalah `detached` tetapi tidak mengenali masalah stdin.

**Mengapa tes 11.2i lolos.** `p11-2i-folder-terminal-interaksi.mjs:127` memakai `waitFor` yang berhenti begitu **ada** proses PowerShell ber-`WORKS_CWD`; setelah itu tidak memeriksa proses masih hidup. Tombol Folder tidak terkena (`shell.openPath` mengurus Explorer sendiri), itu sebabnya hanya Terminal yang rusak.

**Dev/demo vs build terpaket.** Tidak ada perbedaan kode jalur ini (sama, `spawn` di proses utama). Build terpaket tidak diuji; tidak ada alasan jalur ini berbeda karena akarnya perilaku stdin NUL, bukan jalur berkas.

**Konflik keputusan.** Tidak ada: P6/P7 (titik awal home, selalu aktif) tidak berubah. Tidak perlu pertanyaan pemilik.

**Usulan 11.2o — Perbaikan terminal.** Berkas: `apps/desktop/src/path-ipc.mjs`, `apps/desktop/src/path-ipc.test.mjs` (atau yang ada), `apps/desktop/test/p11-2i-folder-terminal-interaksi.mjs`. Ubah opsi `spawn` (varian C atau D; D lebih mandiri dari proses Works, tetapi cwd harus tetap lewat `cwd`/`WORKS_CWD`, bukan string perintah). Tes Electron memeriksa proses **tetap hidup ≥ 8 detik** dan memeriksa jendela hosting muncul. Selesai bila: klik OS nyata (jendela terlihat) membuka terminal yang bertahan di folder home / folder kerja. Sonnet medium. Boleh paralel (hanya `apps/desktop`).

---

## 3. Jawaban terlalu ke kiri saat sidebar riwayat tertutup dan rail terbuka (foto 3)
**Ukuran terukur** (kolom pesan `[data-chat-column]`, lebar 768; sidebar `hidden`):

| Jendela | Rail tertutup | Rail terbuka | Pergeseran | Jarak kolom → rail terbuka |
|---|---|---|---|---|
| 1280 | 252–1020 | 111–879 | −141 | rail mulai di 1004; jarak ke kolom 125 |
| 1488 | 356–1124 | 215–983 | −141 | rail di 1212; jarak 229 |
| 1712 | 468–1236 | 327–1095 | −141 | rail di 1436; jarak 341 |

Sidebar `rail` (56 px) dan `expanded` (280 px) di 1280: kolom 139–907 dan 304–966 (menyusut ke 662). Komposer mengikuti persis (offset +17 dari kolom). PNG: `b3-<lebar>-sidebar-hidden-rail-{terang,gelap}`, `b3-<lebar>-sidebar-hidden-tanpa-rail-terang`, `b3-1712-sidebar-expanded-rail-terang`.

**Akar.** Rail docked (≥1280 px, `RAIL_DOCK_QUERY`) mengubah `--insw` menjadi 282 px (`chat.tsx:639`, `session-rail.tsx:16`). Kolom gulir: `paddingRight: calc(var(--insw) + 24px)` (`chat.tsx:723`); dock/komposer: `paddingRight: var(--insw)` (`chat.tsx:792`). Kolom (`mx-auto max-w-(--chat-column-width)` 768) dipusatkan di sisa ruang, jadi pergeseran selalu ½ × 282 = 141 px, termasuk di 1712 px, padahal di sana kolom tidak menyentuh rail (jarak 341). Rail sendiri melayang (`absolute right-[18px]`, `session-rail.tsx:112`), jadi ruang itu dipesan walau kolom tidak akan bertabrakan. Hanya di 1280 kolom pusat (252–1020) benar-benar menimpa rail (mulai 1004) sebesar 16 px.

**Konflik.** Mockup `.area{--insw:282px}` dan `.scroll{padding-right: calc(var(--insw)+24px)}` (`mockup-14b.html:1504-1506`) + rencana 5.8 (`rencana-perbaikan-pasca-audit-14b.md:528`) menetapkan pemesanan penuh. Perilaku sekarang **sesuai mockup**; masukan pemilik menyimpang darinya. Pertanyaan Q3.

**Usulan 11.2p — Kolom chat dengan rail.** Berkas: `chat.tsx` (rumus `railInset`/padding), `session-rail.tsx` (konstanta), `chat-chapters.tsx` (TOC memakai `--insw`), tes `p5-8-area-chat-interaksi.mjs`, gerbang `side-chat`. Selesai bila: PNG terang+gelap 1280/1488/1712 sidebar tersembunyi + rail terbuka sesuai Q3, tanpa tabrakan dengan rail, komposer sejajar kolom. Sonnet medium. Boleh paralel dengan 11.2n/o/q/r.

---

## 4. Tasks, Schedule, Knowledge disamakan dengan Settings (tanpa foto)
**Struktur halaman.**
- **Tasks** (`routes/tasks.tsx`): enam tab segmented di toolbar: **Scheduled** (inilah "Schedule" pemilik; bukan halaman tersendiri), Reminders, Workflows, Activity, Notifications, Audit log.
- **Knowledge** (`routes/knowledge.tsx`): empat tab: Memory, Skills, Catalog, Search.
- Tiga halaman itu = 10 tab. Pembungkus sama: `AppToolbar` + `mx-auto max-w-3xl px-3 py-4 sm:px-4 sm:py-6`.
PNG semua tab terang + gelap: `b4-tasks-<tab>-{terang,gelap}`, `b4-knowledge-<tab>-{terang,gelap}`; acuan Settings: `b4-settings-referensi-appearance-{terang,gelap}`, `b4-settings-referensi-connectors-terang`.

**Tabel inventaris** (nilai terukur di Electron; DPR 1,25; "Settings" = pane Appearance/Connectors setelah 11.2d–f):

| Halaman | Elemen | Sekarang | Acuan Settings |
|---|---|---|---|
| Tasks, Knowledge (semua tab) | Judul toolbar | `<h1>` 15/600 | judul pane 15/600 (sama) |
| Tasks, Knowledge | Pemilih tab | `SegmentedControl` varian default, label 11 px, tinggi ≈24, di toolbar | varian `pane` 13 px / tinggi 30 / radius 12 |
| Semua tab | Kartu | `Card` kit: latar `surface` (242,242,247), padding 20, radius 12, garis 0,5 px | `PaneCard`: latar `background` (putih), tanpa padding kartu (baris `px-3.5 py-[9px]`), radius 12, garis 0,5 px |
| Semua tab | Judul kartu | 15/600 di dalam kartu | judul kelompok 12/500 di luar kartu, atau header `.ch` 13/500 di dalam |
| Semua tab | Deskripsi kartu | 14/400 muted di bawah judul | 12/400 muted di bawah label baris |
| Reminders, Memory, Workflows, Catalog, Search | `Field` label | 14/600 di atas input | `Row`/`FormRow` label 13/400 |
| Reminders, Memory | Input teks | tinggi 40, 14 px (`inputClass` `h-10 text-body`) | tinggi 32, 13 px |
| Reminders, Memory, Skills | Select | tinggi 32, **14 px** | tinggi 32, **12 px** |
| Scheduled, Skills, Memory | Tombol utama/aksi baris | campuran: `sm` 28 × 12 px (New scheduled task, Add memory) dan `md` 32 × 14 px (Add reminder, Search, Edit, Delete) | aksi baris `sm` 28 × 12 px; `md` hanya untuk aksi utama form |
| Memory, Skills, Catalog | Badge / chip | 12/600, 21 px tinggi, `px-2` | 11/400, 14 px tinggi, `px-1.5` |
| Memory, Activity, Audit | Daftar baris | baris dipisah garis, metadata 11–12 px | `Row` 0,5 px, 9 px vertikal |
| Semua tab | Lebar isi | `max-w-3xl` (768) penuh halaman | lebar modal Settings (900 × 600 bawaan, 11.2l) |
| Semua tab | Tombol tanpa `size` | ≈18 dari 35 `<Button>` di `components/tasks`, ≈24 dari 40 di `components/knowledge` (hitungan per baris, perkiraan) | `size="sm"` |

Catatan: ukuran teks Tasks/Knowledge **bukan** lebih kecil dari Settings; teks isinya 14 px (Settings 13/12). Yang terlihat kecil: label tab 11 px, badge, metadata 11–12 px, dan tombol `sm` 12 px. Settings punya pengaturan "Interface text size" (Small/Default/Large, Appearance) yang berlaku untuk keduanya; apakah pemilik memakai "Small", tidak diketahui (Q4a).

**Konflik.** Mockup 14b hanya menggambar Appearance dan Notifications (sub-fase 0.4); halaman Tasks/Knowledge tidak punya seksi mockup yang membedakan gayanya. Permintaan "semua konsisten" selaras dengan 11.2d–f. Konflik hanya pada ukuran teks: pemilik minta lebih besar sementara acuan Settings lebih kecil dari isi Tasks. Pertanyaan Q4a, Q4b.

**Usulan sub-phase** (berurutan; satu cabang = satu PR; tiap sub-phase PNG terang+gelap semua tab + `test:ui-sweep` + vitest):
- **11.2t0 Fondasi halaman** (Sonnet high, mulai dulu): pembungkus halaman (lebar, padding), `AppToolbar` tab memakai segmented varian `pane`, skala tipografi sesuai Q4a, daftar `Card` → `PaneCard`/`Row`/`FormRow` pemetaan (aturan satu halaman contoh: Reminders). Berkas: `routes/tasks.tsx`, `routes/knowledge.tsx`, `app-toolbar.tsx`, `ui/segmented-control.tsx`, `kit.tsx`, `reminders-tab.tsx` (contoh).
- **11.2t1 Tasks** (Sonnet high): `jobs-tab`, `workflows-tab`, `activity-tab`, `log-tabs`, `job-permissions`, `reminders-tab`. Setelah 11.2t0.
- **11.2t2 Knowledge** (Sonnet high): `memory-tab`, `skills-tab`, `catalog-tab`, `search-tab`, `tools-section`. Setelah 11.2t0; **11.2t1 ∥ 11.2t2** (berkas terpisah).
- Menyentuh `app-toolbar.tsx`: urutkan **11.2s (butir 7) sebelum 11.2t0**.

---

## 5. Tombol API key terlalu besar (foto 4)
**Keadaan sekarang.** Settings › Models & keys › API keys: tombol Save/Test/Remove tinggi **32 px**, teks **14 px**, `px-3.5` (lebar Save 63, Test 59). Tombol lain di pane yang sama (Add provider, Edit, Add model, Fallbacks): tinggi **28 px**, **12 px**, `px-2.5`. Input kunci tinggi 40 px, 14 px. PNG: `b5-1-models-keys-atas-terang` (tombol sm), `b5-2-api-keys-{terang,gelap}` (tombol md).

**Akar.** `keys-section.tsx:62,65,69,140`: `<Button variant="secondary">` tanpa `size` → `md` (`button.tsx:22-24`, `h-8 px-3.5`). Tombol Settings lain memakai `size="sm"` (`h-7 px-2.5 text-footnote`). Berkas Settings dengan nol `size="sm"`: `keys-section.tsx` (4 tombol), `desktop-section.tsx` (6), `diagnostics-section.tsx` (3), `plugins-section.tsx` (4), `proactive-card.tsx` (2); dialog tambah/edit provider di `providers-section.tsx:109,112,278,281` juga `md`. Sebagian `md` mungkin sengaja (aksi utama form); belum dinilai per kasus.

**Konflik.** Tidak ada; permintaan selaras dengan tombol Settings lain. Cakupan: Q5.

**Usulan 11.2q — Tombol Settings.** Berkas: `keys-section.tsx` (+ file lain sesuai Q5), tes yang mengunci tinggi tombol. Selesai bila: PNG terang+gelap API keys, semua tombol 28 px / 12 px. Sonnet medium (Haiku medium cukup bila hanya `keys-section.tsx`). Boleh paralel.

---

## 6. Tombol jendela tidak ikut redup saat Settings terbuka (foto 5)
**Keadaan sekarang (terbukti).** Dengan Settings terbuka, halaman meredup tetapi pojok kanan atas (minimize/maximize/close) tetap penuh: **putih `#fff` di tema terang** (halaman redup ≈ `#999`), **`#1c1c1e` di tema gelap** (halaman redup ≈ `#0b0b0c`), simbol tetap putih/hitam penuh. PNG (jendela asli 1619 × 1029, via `PrintWindow`): `b6-0-jendela-tanpa-settings-{terang,gelap}`, `b6-1-jendela-settings-terbuka-{terang,gelap}`.

**Akar.**
- Strip tombol adalah `titleBarOverlay` Electron (Windows). Dibuat dengan `{ color: background, symbolColor: foreground, height: 48 }` (`theme.mjs:29-31`, dipakai `windowChrome` saat membuat jendela dan `setTitleBarOverlay` di `main.mjs:558`). Warna dari `THEME_COLORS`: terang `#ffffff` / `#000000`, gelap `#1c1c1e` / `#ffffff`.
- Strip digambar OS di atas konten web. `z-index` tidak berpengaruh. Backdrop modal `bg-(--overlay)` (`dialog.tsx:25`, `alert-dialog.tsx:19`; token `--overlay` = hitam 40 % terang, 60 % gelap, `styles.css:228,289`) hanya menutupi lapisan web.
- `setTitleBarOverlay` hanya dipanggil dari `desktop:set-theme` (`main.mjs:558`). Renderer tidak punya cara memberi tahu proses utama bahwa modal terbuka.
- Pergantian tema sudah memperbarui overlay (`theme.ts:46` → `setTheme`), jadi mekanisme penggantian warna terbukti jalan.

**Usulan teknis.**
- IPC baru `desktop:set-title-bar-dim(dimmed: boolean)` (hanya boolean, `assertTrusted`; menambah satu permukaan IPC). Proses utama memakai warna campuran: latar = `background` × (1 − α), simbol = `foreground` × (1 − α), α = alfa `--overlay`: terang α 0,4 → latar `#999999` (simbol hitam tetap), gelap α 0,6 → latar `#0b0b0c`, simbol `#666666`. Nilai harus sama dengan `styles.css`; tambah tes pengunci seperti `THEME_COLORS`.
- Renderer: `DialogOverlay` dan `AlertDialogOverlay` (`ui/dialog.tsx`, `ui/alert-dialog.tsx`, dipakai juga `routes/settings.tsx`) menaikkan penghitung saat dipasang, menurunkannya saat dilepas (beberapa modal bertumpuk).
- `desktop:set-theme` harus tetap menghormati status redup (warna dihitung ulang dari tema + status).
- Belum diuji: apakah `titleBarOverlay.color` menerima alfa (RGBA); diasumsikan **tidak** (Windows menggambar solid), sehingga usulan memakai warna campuran solid. Animasi redup 150 ms (Radix) vs perubahan warna OS langsung: selisih sekejap, dapat diterima atau dihaluskan di proses utama.

**Konflik.** Tidak ada dengan keputusan tercatat; menambah IPC baru yang kecil. Cakupan: Q6.

**Usulan 11.2r — Tombol jendela ikut redup.** Berkas: `apps/desktop/src/main.mjs`, `preload.cjs`, `theme.mjs`, `apps/desktop/src/theme.test.mjs` (atau yang ada), `apps/ui/src/lib/api.ts`, `ui/dialog.tsx`, `ui/alert-dialog.tsx`, tes Electron dengan `PrintWindow` (terang + gelap, Settings terbuka lalu tertutup, tema diganti saat terbuka). Selesai bila: PNG `b6-1-*` baru memperlihatkan strip sama redup dengan halaman, dan kembali normal setelah Settings ditutup. Sonnet high (Electron + IPC). Boleh paralel dengan 11.2o: **keduanya menyentuh `apps/desktop`**, tetapi berkas beda (`path-ipc.mjs` vs `main.mjs`/`theme.mjs`; 11.2o tidak boleh menyentuh `main.mjs`).

---

## 7. Toggle sidebar di header halaman (foto 6)
**Keadaan sekarang.** `app-toolbar.tsx:14` menggambar tombol "Toggle sidebar" di semua `AppToolbar` non-`bare`. Halaman yang memilikinya (terukur ada `button[aria-label="Toggle sidebar"]`): **Inbox, Tasks (semua 6 tab), Knowledge (semua 4 tab), Set up Works, Pair this device.** Chat memakai `bare` (5.6: tanpa tombol sidebar). Settings adalah modal, tanpa toolbar. PNG: `b7-1-inbox-toggle-terang` (foto 6), `b7-2-/b7-3-tasks-sidebar-tersembunyi-toggle-*`, `b7-4-tasks-800px-overlay-toggle-terang`.

**Cara kerja sekarang.** `toggleRail` (`app-shell.tsx:118`): `expanded ↔ rail`; dari `hidden` kembali ke `expanded`; di layar <900 px sama dengan membuka overlay sidebar. Siklus `expanded → rail → hidden` hanya lewat `Ctrl+\` (`cycleMode`). Tombol pelipat lain: "Collapse sidebar" (`app-sidebar.tsx:172`, `expanded → rail`) dan "Expand sidebar" di rail (`app-sidebar.tsx:178`), keduanya `no-drag` sejak 11.2h.

**Akibat bila dihapus.**
- Saat `expanded` atau `rail`, sidebar punya tombolnya sendiri: tidak ada kehilangan, tombol di toolbar hanya duplikat (itu yang pemilik lihat).
- Saat `hidden` (≥900 px, hanya bisa dicapai lewat `Ctrl+\` dua kali atau nilai tersimpan): tidak ada tombol, hanya `Ctrl+\`. Persis kondisi Chat sejak 5.6 (tombol sidebar tidak ada di toolbar chat) dan P5 opsi 1 ("tidak menambah tombol baru").
- **Di bawah 900 px sidebar berupa overlay dan toggle toolbar adalah satu-satunya tombol pembukanya** (selain `Ctrl+\`, tidak tersedia di layar sentuh). Menghapusnya di sana membuat sidebar tak terbuka tanpa papan ketik.

**Konflik.** 5.6 dan 11.2h/P5 menyatakan: Chat tanpa tombol sidebar; sidebar `hidden` dibuka lewat `Ctrl+\`. Permintaan pemilik sejalan dengan itu untuk ≥900 px, bertabrakan untuk <900 px. Pertanyaan Q7.

**Usulan 11.2s — Hapus toggle sidebar.** Berkas: `app-toolbar.tsx`, tes `app-toolbar.test.tsx`/`tabs-toolbar.test.tsx`, uji Electron `p5-1-wadah-sidebar-interaksi.mjs`/`p5-6-toolbar-chat-interaksi.mjs` (periksa apa yang mengunci tombol itu), `ChatToolbarActions` tak berubah. Selesai bila: PNG terang+gelap Inbox/Tasks/Knowledge tanpa tombol; (bila Q7 opsi 1) tombol tetap ada di <900 px. Sonnet medium. **Sebelum 11.2t0** (berkas `app-toolbar.tsx`).

---

## Daftar pertanyaan untuk pemilik (pilihan ganda, rekomendasi pertama)
**Q1. Kartu Sources dan tautan dalam jawaban.** Pertama: apakah kunci Tavily (Settings › Models & keys › API keys › "Tavily (web search)") sudah terisi? Tanpa kunci itu model tidak punya pencarian web dan tidak ada sumber bernomor.
1. Kartu tetap hanya memuat hasil pencarian web; bila Tavily belum terisi, teks kosongnya menjelaskan dan menunjuk ke API keys. Tautan dalam teks jawaban tidak dihitung. (Direkomendasikan: tautan yang ditulis model tanpa pencarian bisa saja tidak benar, jadi tidak diberi bobot sama.)
2. Kartu juga memuat tautan dari teks jawaban sebagai bagian terpisah "Links in answer" (domain unik, tanpa nomor `[n]`), di bawah daftar sumber pencarian.
3. Kartu memuat gabungan keduanya tanpa pemisah.

**Q3. Posisi jawaban saat rail terbuka (mockup 5.8 memesan 282 px penuh).**
1. Bergeser hanya sejauh perlu agar tidak menimpa rail, dengan jarak 24 px: di 1280 sekitar 40 px ke kiri, di ≥1488 tidak bergeser sama sekali. (Direkomendasikan: sesuai "geser sedikit"; rail melayang jadi tidak butuh ruang pasti.)
2. Bergeser setengah dari sekarang (≈70 px) di semua lebar.
3. Tetap seperti sekarang (mockup), tidak diubah.

**Q4a. Ukuran teks acuan Tasks/Knowledge** (isi Tasks sekarang 14 px, Settings 13/12; yang kecil: label tab 11, badge 11–12, metadata, tombol `sm` 12).
1. Pakai skala Settings sebagai satu-satunya acuan, tetapi tidak ada teks di bawah 12 px (label tab → 13, badge/metadata → 12); Settings ikut menaikkan teks 11 px-nya. (Direkomendasikan.)
2. Naikkan skala bersama untuk Settings **dan** dua halaman: label 14, deskripsi 13, tombol baris 13 (perubahan besar, menyentuh `kit.tsx` dan semua pane Settings).
3. Tasks/Knowledge memakai skala sendiri yang lebih besar dari Settings (tidak lagi sama persis).

**Q4b. Pemetaan komponen.**
1. Semua `Card` jadi `PaneCard` + `Row`/`FormRow`: judul kelompok di luar kartu (12/500), kartu putih 0,5 px, form berat (Reminders, Memory) memakai `FormRow` selebar kartu (P3 yang sudah disetujui). Hanya tab di toolbar jadi segmented `pane`. (Direkomendasikan.)
2. Sama seperti 1, plus lebar isi disamakan dengan lebar kartu Settings (≈630 px) alih-alih 768 px.
3. Hanya samakan warna, radius, font, dan tombol; tata letak kartu (judul di dalam, form di atas-bawah) dibiarkan.

**Q5. Cakupan tombol kecil.**
1. Semua tombol Settings yang sekarang `md` dan bukan aksi utama form menjadi `sm` (keys, desktop, diagnostics, plugins, proactive, dialog provider). Aksi utama form (mis. "Save and test") tetap `md`. (Direkomendasikan: "seperti style tombol di setting".)
2. Hanya tombol API key (Save/Test/Remove, termasuk form "new key").
3. Semua tombol di Settings jadi `sm`, termasuk aksi utama.

**Q6. Cakupan redupnya tombol jendela.**
1. Semua modal (Settings, dialog konfirmasi, dialog lain yang memakai overlay Radix). Pratinjau layar penuh (`chat-artifact-diagram`, `chat-file-preview-panel`) tidak termasuk dulu. (Direkomendasikan.)
2. Hanya Settings.
3. Semua modal termasuk pratinjau layar penuh dan lightbox.

**Q7. Toggle sidebar di toolbar.**
1. Hapus di semua halaman ber-toolbar (Inbox, Tasks, Knowledge, Set up, Pair) pada lebar ≥900 px; tetap tampil di <900 px (overlay) karena itu satu-satunya pembuka tanpa papan ketik. Saat sidebar `hidden`, dibuka dengan `Ctrl+\` saja (sama seperti Chat). (Direkomendasikan.)
2. Hapus di semua halaman dan semua lebar; di <900 px hanya `Ctrl+\`.
3. Hapus hanya di Tasks, Knowledge, dan Inbox; Set up dan Pair tetap.

## Pemecahan sub-phase (usulan)
Satu cabang = satu PR; "paralel" hanya bila berkas terpisah. Semua mulai dari `main` terbaru.

| Sub-phase | Isi | Berkas utama | Setelah | Model |
|---|---|---|---|---|
| 11.2n | Sources (Q1) | `sources-card.tsx`, `i18n.tsx`, tes | Q1 | Sonnet medium |
| 11.2o | Terminal: perbaiki `spawn` + tes umur proses | `path-ipc.mjs`, `p11-2i-…-interaksi.mjs` | – | Sonnet medium |
| 11.2p | Kolom chat + rail (Q3) | `chat.tsx`, `session-rail.tsx`, `chat-chapters.tsx` | Q3 | Sonnet medium |
| 11.2q | Tombol Settings kecil (Q5) | `keys-section.tsx` (+ lain per Q5) | Q5 | Sonnet medium |
| 11.2r | Tombol jendela redup (Q6) | `main.mjs`, `preload.cjs`, `theme.mjs`, `api.ts`, `ui/dialog.tsx`, `ui/alert-dialog.tsx` | Q6 | Sonnet high |
| 11.2s | Hapus toggle sidebar (Q7) | `app-toolbar.tsx`, tes | Q7 | Sonnet medium |
| 11.2t0 | Fondasi halaman Tasks/Knowledge (Q4a, Q4b) | `routes/tasks.tsx`, `routes/knowledge.tsx`, `ui/segmented-control.tsx`, `kit.tsx`, `reminders-tab.tsx` | 11.2s, Q4a, Q4b | Sonnet high |
| 11.2t1 | Tasks | `components/tasks/*` | 11.2t0 | Sonnet high |
| 11.2t2 | Knowledge | `components/knowledge/*` | 11.2t0 (∥ 11.2t1) | Sonnet high |

Paralel aman: 11.2o ∥ 11.2p ∥ 11.2q ∥ 11.2r ∥ 11.2n (berkas tak beririsan; 11.2q dan 11.2t* menyentuh `kit.tsx` hanya bila Q4a opsi 2, jadi urutkan 11.2q sebelum 11.2t0 bila itu). 11.2o lebih dulu karena tombol terminal adalah cacat fungsi.

## Catatan tambahan
- `apps/desktop/test/p11-2i-folder-terminal-interaksi.mjs` lolos walau fitur rusak (lihat butir 2): tes baru harus memeriksa umur proses.
- Bukan bagian masukan: saat menguji, jendela demo menampilkan banner "Works is not connected" karena data demo tanpa kunci (sama seperti 11.2a).
