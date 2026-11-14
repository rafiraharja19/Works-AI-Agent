# Rencana perbaikan masukan demo 11.2 (11.2b–11.2l)

Turunan [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md) P11. Sumber:
- masukan pemilik 2026-11-14: [foto + teks](foto-11-2-pemilik/masukan.md);
- audit 11.2a: [laporan](../status/uji-14b/p11-2a/laporan.md), PR 474.

Aturan kerja tiap sub-phase sama dengan rencana pasca-audit.

## Keputusan pemilik (2026-11-14)
| # | Topik | Keputusan |
|---|---|---|
| P1 | Kotak jawaban AI | Hapus semua tampilan kotak: saat diam, hover, dan terpilih. Klik jawaban tetap memilihnya untuk kartu Sources ("Answer N of M"), tanpa sorotan. Mencabut tampilan `.msel` mockup `#sources` (6.5a) |
| P2 | Code font | Combobox yang bisa dicari: "Default (JetBrains Mono)" + font monospace terpasang dari `queryLocalFonts`. Izin `local-fonts` diberikan di sesi Electron; tanpa IPC baru; monospace disaring di klien. Mencabut "teks bebas" 14b.21 beserta keadaan "Font kode tidak valid" |
| P3 | Form berat di Settings | Kartu gaya acuan foto 3. Textarea/input ditaruh di baris sendiri selebar kartu, di bawah labelnya |
| P4 | Halaman awal | Hanya sapaan + composer. Kartu Can help/Limits, chip saran, dan catatan "No conversation yet…" dihapus. Mengganti chip di L0.1/L4.1 `rencana-14b-lanjutan.md` |
| P5 | Sidebar | Perbaiki wilayah drag saja, tanpa tombol baru (5.6 tetap) |
| P6 | Folder/terminal tanpa environment | Titik awal folder home pengguna, ditentukan proses utama |
| P7 | Arti "environment" | Folder kerja percakapan; bila kosong, folder izin pertama (aturan `get_work_folder` sekarang); selebihnya P6 |
| P8 | Progres update (permintaan pemilik 2026-11-14) | Settings › Desktop menampilkan progres update: satu baris "Updates" di kartu Desktop dengan status teks (Checking… / Downloading <versi> · N% · X of Y MB / Ready to install / Installing…) dan bar progres tipis di bawahnya. Tombol berubah sesuai keadaan (Check for updates / Restart and install). Dialog OS yang ada tetap |
| P9 | Ukuran modal Settings (permintaan pemilik 2026-11-14) | Pilihan Small 760×520 / Medium 900×600 (bawaan, sekarang) / Big 1100×760, tetap menyusut bila jendela lebih kecil (`min(…, 100vw/100vh − 32px)`). Diatur di Appearance › General, baris "Settings size" dengan segmented Small / Medium / Big di bawah "Transcript width" |

Acuan visual Settings adalah foto 3 (Appearance › General), nilai terukur di laporan 11.2a §3 "Acuan". Mockup `.card/.r/.sec` cocok dengan acuan itu. Kartu tanpa latar (`.card` mockup).

## Sub-phase
| Id | Isi | Berkas utama | Setelah | Model |
|---|---|---|---|---|
| 11.2b | Kotak jawaban (P1) | `chat-message-item.tsx`, tes `sources`/`chat-bubble`, seksi gerbang `sources` | – | Sonnet medium |
| 11.2d | Fondasi kartu Settings: `PaneHeading`/`PaneCard`/`PaneRow` bersama (deskripsi di bawah, 0,5 px, 9×14, tanpa latar); `Card` pane diganti/dibatasi; `rounded-card` didefinisikan atau dihapus (+ `chat-chapters.tsx`); `SegmentedControl` default tidak memotong teks; tes pengunci token radius | `styles.css`, `design-tokens.test.ts`, `ui/segmented-control.tsx`, `settings/kit.tsx`, `usage-section.tsx`, `appearance-section.tsx`, `chat-chapters.tsx` | – | Sonnet high |
| 11.2g | Landing (P4) | `chat-landing-state.tsx`, `lib/i18n.tsx` | – | Sonnet medium |
| 11.2c | Code font Combobox (P2) | `appearance-section.tsx`, `lib/appearance.ts`, `apps/desktop/src/main.mjs` (izin `local-fonts`) | 11.2d | Sonnet medium |
| 11.2e | Settings General + Models + Safety (P3) | notifications, personal, learning, remembers, memory-upkeep, providers, keys, usage, approvals, access, project-instructions | 11.2d | Sonnet high |
| 11.2f | Settings Work + Devices (P3) | automations, webhooks, proactive, tool-hooks, subagents, external-agents, plugins, browser, remote, email, whatsapp, data, desktop, diagnostics, developer | 11.2d; paralel 11.2e | Sonnet high |
| 11.2h | Sidebar no-drag (P5) | `styles.css`, `app-sidebar.tsx`, uji Electron (klik OS nyata, jendela terlihat) | 11.2d | Sonnet medium |
| 11.2i | Folder/terminal (P6, P7) | `chat-toolbar-actions.tsx`, `path-ipc.mjs`, `main.mjs`, `preload.cjs`, `i18n.tsx` | 11.2g, 11.2c (`main.mjs`) | Sonnet high |
| 11.2j | Progres update di Settings › Desktop (P8): status `onStatus` (`updates.mjs`) dikirim ke renderer lewat IPC push (`desktop:update-status`, hanya ke jendela tepercaya; tanpa argumen dari renderer), ditambah fase `checking`/`installing` dan byte (`transferred`/`total`); baris Updates + bar progres di `desktop-section.tsx` memakai `Row` kit | `updates.mjs`, `main.mjs` (kirim status), `preload.cjs` (langganan), `desktop-section.tsx`, `lib/api.ts`, `i18n.tsx`, tes | 11.2i (`main.mjs`, `preload.cjs`) | Sonnet high |
| 11.2l | Ukuran modal Settings (P9): field `settingsSize` di `APPEARANCE_FIELDS` (`data-settings-size`), setara di `public/theme-init.js`; token `--settings-w/h` di `styles.css`; `routes/settings.tsx` memakai token; baris segmented di `appearance-section.tsx` | `lib/appearance.ts`, `public/theme-init.js`, `styles.css`, `routes/settings.tsx`, `appearance-section.tsx`, tes | – (berkas terpisah dari 11.2j; boleh paralel) | Sonnet medium |

- Gelombang 1: 11.2b ∥ 11.2d ∥ 11.2g. Berkas terpisah, maksimal 3 sesi Electron.
- Gelombang 2: 11.2c, 11.2e ∥ 11.2f, 11.2h.
- Gelombang 3: 11.2i, lalu 11.2j (berkas desktop sama).
- 11.2j diuji dengan server feed lokal tiruan (`WORKS_UPDATE_FEED` ke folder berisi `latest.yml` + installer uji) di build terpasang `win-unpacked`/installer, bukan feed R2 nyata; uji tiap keadaan terang+gelap 1280/1712. Bila uji unduhan nyata tidak bisa diotomasi, tulis langkah uji manual untuk pemilik.
- Tiap sub-phase UI:
  - PNG terang+gelap 1280/1712;
  - vitest;
  - `test:ui-sweep` seksi terkait;
  - gerbang mockup bila seksinya ada.
- Mockup diperbarui agar mengikuti P1, P2, P4 di sub-phase masing-masing (`docs/design/mockup-14b.html` + `scripts/mockup-spec.mjs`). Sub-phase yang menyentuh mockup berjalan berurutan.

## Setelah 11.2j dan 11.2l
11.2k demo ulang 11.2 dengan daftar uji yang diperbarui ([brief](../status/penugasan/p11-2k-demo-ulang.md)), lalu 11.3 laporan akhir.

## Masukan demo ulang (11.2m–11.2u)
Sumber:
- masukan pemilik kedua 2026-11-14: [foto + teks](foto-11-2-pemilik-b/masukan.md);
- audit 11.2m: [laporan](../status/uji-14b/p11-2m/laporan.md), PR 494.

### Keputusan pemilik (2026-11-14, kedua)
| # | Topik | Keputusan |
|---|---|---|
| P10 | Kartu Sources (Q1) | Kartu tetap hanya memuat hasil pencarian web (`web_sources`). Tautan dalam teks jawaban tidak dihitung. Bila pencarian web tidak tersedia (kunci Tavily kosong), teks kosong menjelaskannya dan menunjuk ke Settings › Models & keys › API keys |
| P11 | Kolom chat saat rail terbuka (Q3) | Kolom bergeser hanya sejauh perlu agar tidak menimpa rail, dengan jarak 24 px. Di 1280 sekitar 40 px; di ≥1488 tidak bergeser. Mencabut pemesanan penuh `--insw` 282 px mockup 5.8 untuk posisi kolom |
| P12 | Ukuran teks Tasks/Knowledge (Q4a) | Skala sendiri, lebih besar dari Settings: label/isi baris 14, deskripsi dan metadata 13, tombol baris 13, label tab 13, badge 12, judul kelompok 13/500. Tidak ada teks di bawah 12 px. Settings tidak berubah |
| P13 | Komponen Tasks/Knowledge (Q4b) | Semua `Card` jadi `PaneCard` + `Row`/`FormRow` (judul kelompok di luar kartu, kartu tanpa latar 0,5 px, form berat memakai `FormRow` selebar kartu seperti P3). Tab di toolbar memakai segmented varian `pane`. Lebar isi tetap 768 |
| P14 | Tombol Settings (Q5) | Semua tombol di Settings memakai `size="sm"` (28 px, 12 px), termasuk aksi utama form |
| P15 | Tombol jendela redup (Q6) | Strip minimize/maximize/close (`titleBarOverlay`) ikut redup selama ada lapisan redup: semua modal (Settings, dialog konfirmasi, dialog lain), pratinjau layar penuh, dan lightbox. Warna solid hasil campuran dengan alfa `--overlay`, terang dan gelap |
| P16 | Toggle sidebar di toolbar (Q7) | Dihapus di semua halaman ber-toolbar (Inbox, Tasks, Knowledge, Set up, Pair) pada lebar ≥900 px; tetap tampil di <900 px (sidebar overlay). Sidebar `hidden` dibuka dengan `Ctrl+\`, sama seperti Chat |

Butir 2 (terminal) adalah cacat fungsi tanpa keputusan baru: `spawn` dengan `stdio: "ignore"` membuat PowerShell keluar sendiri 1–3 detik setelah terbuka.

### Sub-phase
| Id | Isi | Berkas utama | Setelah | Model |
|---|---|---|---|---|
| 11.2o | Terminal: stdin PowerShell tidak NUL (varian `stdio: ["pipe","ignore","ignore"]` atau `cmd /c start`), cwd tetap lewat `cwd`/`WORKS_CWD`; tes Electron memeriksa proses hidup ≥8 detik | `apps/desktop/src/path-ipc.mjs`, tesnya, `apps/desktop/test/p11-2i-folder-terminal-interaksi.mjs` | – | Sonnet medium |
| 11.2p | Kolom chat + rail (P11) | `chat.tsx`, `session-rail.tsx`, `chat-chapters.tsx`, tes `p5-8-area-chat-interaksi.mjs`, gerbang `side-chat`, mockup `.area`/`.scroll` | – | Sonnet medium |
| 11.2s | Hapus toggle sidebar (P16) | `app-toolbar.tsx`, tes toolbar, uji Electron yang mengunci tombol | – | Sonnet medium |
| 11.2n | Sources teks kosong (P10) | `sources-card.tsx`, `i18n.tsx`, `sources-card.test.tsx`, gerbang `sources` | – | Sonnet medium |
| 11.2q | Tombol Settings `sm` (P14) | `keys-section.tsx`, `desktop-section.tsx`, `diagnostics-section.tsx`, `plugins-section.tsx`, `proactive-card.tsx`, `providers-section.tsx`, seluruh `components/settings` | – | Sonnet medium |
| 11.2r | Tombol jendela redup (P15): IPC `desktop:set-title-bar-dim(boolean)` (`assertTrusted`), warna campuran dihitung di proses utama dan tetap benar saat tema berganti; penghitung lapisan redup di renderer | `main.mjs`, `preload.cjs`, `theme.mjs`, `lib/api.ts`, `ui/dialog.tsx`, `ui/alert-dialog.tsx`, pratinjau layar penuh + lightbox, tes `PrintWindow` | – | Sonnet high |
| 11.2t0 | Fondasi halaman Tasks/Knowledge (P12, P13): pembungkus halaman, tab segmented `pane`, skala teks, contoh Reminders | `routes/tasks.tsx`, `routes/knowledge.tsx`, `app-toolbar.tsx`, `ui/segmented-control.tsx`, `kit.tsx`, `reminders-tab.tsx` | 11.2s | Sonnet high |
| 11.2t1 | Tab Tasks | `components/tasks/*` | 11.2t0 | Sonnet high |
| 11.2t2 | Tab Knowledge | `components/knowledge/*` | 11.2t0; paralel 11.2t1 | Sonnet high |
| 11.2u | Demo ulang ketiga dengan daftar uji yang diperbarui | `docs/status/uji-14b/p11-2/daftar-uji.md` | semua di atas | Sonnet medium |

- Gelombang 1: 11.2o ∥ 11.2p ∥ 11.2s (11.2o cacat fungsi; 11.2s membuka jalan 11.2t0).
- Gelombang 2: 11.2n ∥ 11.2q ∥ 11.2r.
- Gelombang 3: 11.2t0, lalu 11.2t1 ∥ 11.2t2.
- 11.2o dan 11.2r sama-sama di `apps/desktop`, tetapi berjalan di gelombang berbeda.
- Tiap sub-phase UI: PNG terang+gelap 1280/1712 (11.2p juga 1488), vitest, `test:ui-sweep` seksi terkait, gerbang mockup bila seksinya ada. Sub-phase yang menyentuh mockup berjalan berurutan.

Setelah 11.2u: 11.3 laporan akhir.

## Masukan demo akun baru (11.2v–11.2w)
Sumber: [foto + teks](foto-11-2-pemilik-c/masukan.md) (2026-11-14, demo dari `d14e33c7`).

### Keputusan pemilik (2026-11-14, ketiga)
| # | Topik | Keputusan |
|---|---|---|
| P17 | Settings Big dan strip tombol jendela | Hanya ukuran **Big**: tepi atas modal Settings dimulai **8 px di bawah** strip minimize/maximize/close (`titleBarOverlay`), sehingga tidak pernah tertutup strip. Bila jendela terlalu pendek, tinggi modal menyusut (bukan bergeser keluar). Small dan Medium tidak berubah |
| P18 | Favicon kartu Sources | Favicon diambil **lewat backend lokal**: backend meminta `/favicon.ico` (atau ikon dari `<link rel=icon>` halaman akar) langsung ke situs sumber dan menyimpannya di cache disk. Tanpa layanan pihak ketiga (Google s2 dihapus dari `web_search.py`). Gagal → lencana huruf seperti sekarang |

Catatan audit main chat:
- P17: ukuran modal di `styles.css:902-914` (`--settings-w/--settings-h`), penyusutan di `routes/settings.tsx`; tinggi strip dari `theme.mjs` `titleBarOverlay`.
- P18: `faviconsAvailable()` di `lib/favicon-cache.ts` sengaja `false` (12.6, privasi). `web_search.py:150` masih mengisi `favicon` dengan URL Google s2, yang tidak tampil karena CSP/onerror. `sources-card.tsx:39` memakai `item.favicon` bila ada.

### Sub-phase
| Id | Isi | Berkas utama | Setelah | Model |
|---|---|---|---|---|
| 11.2v | Settings Big di bawah strip tombol jendela (P17) | `styles.css`, `routes/settings.tsx`, tesnya, uji Electron Settings | – | Sonnet medium |
| 11.2w | Favicon lewat backend lokal (P18) | router favicon baru di `services/agent`, `web_search.py`, `sources-card.tsx`, `lib/favicon-cache.ts`, tes | – | Sonnet medium |

11.2v dan 11.2w paralel (berkas berbeda). Gelombang 3 (11.2t0–t2) tetap menunggu aba-aba pemilik.

### Keputusan pemilik tambahan untuk gelombang 3 (2026-11-14)
| # | Topik | Keputusan |
|---|---|---|
| P19 | Tombol di Tasks/Knowledge | Ukuran tombol baru khusus halaman: tinggi **30 px**, teks **13 px**, untuk semua tombol di Tasks/Knowledge (aksi baris dan aksi utama form). Settings tetap `sm` (P14) |
| P20 | Input dan select di Tasks/Knowledge | Tinggi **32 px**, teks **14 px** (padat seperti Settings, teks mengikuti skala halaman P12) |
| P21 | Pola form halaman (tinjauan PR 508) | Judul kelompok di **luar** kartu (P13 ditegaskan); aksi form rata kanan di baris bawah kartu, Batal di kiri aksi utama; field pendek (tanggal, prioritas, ulang) satu `Row` dengan kontrol rata kanan, field teks panjang `FormRow` selebar kartu |

## Masukan demo ketiga (11.2x–11.2y)
Sumber: [foto + teks](foto-11-2-pemilik-d/masukan.md) (2026-11-14, demo 11.2u dari `3b3f4878`).

### Keputusan pemilik (2026-11-14, keempat)
| # | Topik | Keputusan |
|---|---|---|
| P22 | Kotak kode kartu izin/Run code | Efek buram (gradien) di bawah kotak kode yang bisa digulir dihapus. Kotak tetap bisa digulir |
| P23 | Judul kelompok (mis. "General") | 1 px lebih besar dari isi kartu, tebal 600, warna teks utama (bukan abu): Settings 14/600, Tasks/Knowledge/Inbox 15/600 |
| P24 | Warna kartu | Gaya Apple grouped: terang = kartu putih di atas latar halaman abu; gelap = kartu sedikit **lebih terang** dari latar halaman. Garis 0,5 px tetap. Menggantikan "kartu tanpa latar" di P13 |
| P25 | Cakupan P23–P24 | Settings, Tasks, Knowledge, Inbox. Chat dan rail sesi tidak berubah |

### Sub-phase
| Id | Isi | Berkas utama | Model |
|---|---|---|---|
| 11.2x | Hapus gradien bawah kotak kode kartu izin (P22) | `components/question-card/approval-blocks.tsx` (`Frame`, baris 19: dipakai blok Command dan Proposed changes), tesnya | Sonnet medium |
| 11.2y | Judul kelompok + warna kartu (P23–P25) | `kit.tsx` (`PaneHeading`, `PaneCard`), token latar halaman/kartu di `styles.css`, pembungkus Settings, `PageShell`, halaman Inbox | Sonnet medium |

11.2x ∥ 11.2y (berkas berbeda).

## Audit "Couldn't send your answer." (11.2z)
Sumber: [laporan audit](../status/uji-14b/p11-2z/laporan.md) (PR 516, 2026-11-14).

### Keputusan pemilik (2026-11-14)
| # | Topik | Keputusan |
|---|---|---|
| P26 | Perbaikan galat kirim jawaban kartu izin/AskUser | Opsi **A lalu B**. A: frame `error` SSE membawa `code`; kartu menampilkan sebab; ulang otomatis hanya untuk galat sementara. B (sesudah A merge): Deny dan kartu kedaluwarsa diselesaikan lokal tanpa memanggil model; didahului uji eksekusi ganda (Retry setelah tool sudah jalan) |

### Sub-phase
| Id | Isi | Model |
|---|---|---|
| 11.2za | Opsi A: kode galat + sebab di kartu + ulang hanya galat sementara | Sonnet high |
| 11.2zb | Opsi B: Deny/kedaluwarsa tanpa model (brief ditulis setelah 11.2za merge) | Sonnet high |

## Saran pemilik: tema Tasku light (2026-11-14)
| # | Topik | Keputusan |
|---|---|---|
| P27 | Mode light TasKU di Works | Tema baru di Settings > Appearance: Theme = System / Light / Dark / **Tasku light**; Light Apple tetap. Palet diambil dari `D:\VSCode\TaskuBuddyWebDevelopment` dengan izin **baca saja** (tanpa menulis, build, menjalankan apa pun, atau Supabase). Dikerjakan **setelah 11.2za dan 11.2zb** merge |

### Keputusan pemilik setelah 11.2zb0 (2026-11-14)
Sumber: [laporan 11.2zb0](../status/uji-14b/p11-2zb0/laporan.md) (PR 524).

| # | Topik | Keputusan |
|---|---|---|
| P28 | Bentuk 11.2zb | Opsi 1 dulu: Deny dan kedaluwarsa diselesaikan lokal tanpa model, dengan penjaga penanda (`load_action_result`: tool yang sudah jalan tidak boleh diubah jadi "ditolak"). Lalu opsi 2 sebagai **11.2zc**: penanda write-ahead (migrasi) menutup celah eksekusi ganda saat simpan hasil gagal atau proses mati; keadaan "tidak pasti" ditanyakan ke pengguna, tidak dijalankan ulang |
