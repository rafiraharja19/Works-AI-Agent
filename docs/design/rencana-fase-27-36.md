# Rencana Fase 27–31 dan 33–36: bug, design system, polish, workspace tab, Bot, settings pendukung

Status: **disetujui pemilik 2026-12-08** (arah rencana, renumber, dan keputusan KP-1..KP-8). Sumber: catatan pemilik "Daftar Prompt PLAN (Audited)" (51 butir A1–I5, vault Obsidian pemilik, 2026-12-08) beserta mockup interaktif yang ditautkan di sana; acuan visual utama `mockup-works-unified.html`. Dokumen ini melengkapi [rencana-fase-25-34.md](rencana-fase-25-34.md); bila berbeda untuk Fase 27–31 dan 33–36, dokumen ini yang berlaku.

Path backend tanpa awalan berada di `services/agent/`; path UI tanpa awalan berada di `apps/ui/src/`. Nomor baris diaudit pada `main` @ 8a4c106a (2026-12-08); audit mini tiap irisan memperbaikinya bila bergeser.

## 1. Tujuan dan batas

- Menutup empat bug yang ditemukan pemilik (A1–A4) sebelum rilis 1.13.0.
- Memasang fondasi design system (token warna, font, primitif UI) **sebelum** polish permukaan, workspace tab, dan Bot, supaya permukaan tidak dikerjakan dua kali.
- Mengganti drawer side chat (`SidePanel`) dengan tab workspace (Full Replacement). Isi lama Fase 28 menjadi jenis tab di Fase 34.
- Menambah Bot (adaptasi pola Bot Orca, 3 lapis) dan settings pendukung.
- Riset E1, E2, C2, dan I5 hanya menghasilkan dokumen (fase R).
- Di luar batas: perubahan tema terang dan `tasku-light` (G1 hanya tema gelap); STT lokal (A4 memakai backend Gemini, PLAN "STT lokal tidak termasuk" tetap berlaku); adopsi tujuh kelompok fitur Orca yang dilarang I5.

## 2. Keputusan pemilik

| ID | Keputusan |
|---|---|
| KP-1 | **Renumber semua mulai 27** (2026-12-08). Fase baru 27–31 = bug, token & font, primitif UI, polish, fitur mandiri. 32 = Fase 27 lama. 33 = workspace shell. 34 = isi Fase 28 lama sebagai tab. 35 = Bot inti. 36 = settings pendukung. 37–42 = Fase 29–34 lama. R = riset. |
| KP-2 | Fase 27–31 ikut rilis **1.13.0**, yang dirilis di 32.8 (dulu 27.8). 33–34 = 1.13.1. Rilis 35 dan 36 ditentukan pemilik nanti. 37 = 1.14.0 … 42 = 1.18.0 (tidak berubah). |
| KP-3 | **Full Replacement:** `SidePanel` dipensiunkan; side chat, terminal, browser, berkas, dan Bot menjadi jenis tab di `WorkspaceTabBar`. Keputusan D-1..D-12 dan E-1..E-8 di ADR PR #855 tetap; hanya bagian tata letak yang direvisi di 33.0. |
| KP-4 | Side chat tetap bisa dilepas ke jendela OS lewat ContextMenu tab ("Pop out to window"); `apps/desktop/src/side-chat-window.mjs` dipertahankan. |
| KP-5 | Lebar `AppSidebar` bawaan **245 px**, rentang tarik **190–360 px**; Bots dan Recents terbuka bawaan. *Diubah pemilik 2026-12-09 (semula 280 px, 200–440 px) mengikuti mockup Obsidian `mockup-works-unified.html` (baris 68-73, 242-244, 1125-1134).* |
| KP-6 | Bot memakai **3 lapis**: Bot (profil + kebijakan) → `dispatch_bot` (sesi worktree, memperluas Fase 39) → subagent. `nestedWorkerMaxDepth=1`. Kebijakan Bot `inherit_global=0`: Bot hanya memakai tool, skill, dan MCP yang di-whitelist. |
| KP-6a *(2026-12-31, menunggu konfirmasi pemilik)* | **Pengganti sebagian KP-6**, mengikuti perintah pemilik 2026-12-31 (tiru Orca saat Boss mendelegasikan): `dispatch_bot` membuka **chat tugas** di Bot penerima, bukan sesi worktree. Sesi worktree tetap ada untuk perubahan kode di repo, dimulai dari chat tugas lewat `start_session`. Tiga lapis, `nestedWorkerMaxDepth=1`, dan `inherit_global=0` tetap. Rincian: [rencana-tab-per-bot.md](rencana-tab-per-bot.md) bagian 6. |
| KP-7 | Kartu Editor & Diff masuk `Settings > Appearance` (I2). |
| KP-8 | `mockup-works-unified.html` menjadi acuan visual utama; `mockup-bot-works-v5.html` basi untuk tata letak (masih memakai drawer 290 px). |

## 3. Riset per butir

Kolom "Ke mana" menunjuk irisan di §5. Semua temuan kode diperiksa di `main` @ 8a4c106a.

| Butir | Temuan | Ke mana |
|---|---|---|
| A1 zoom gambar | `chat-file-preview-panel.tsx:601`: label persen dirender sebelum tombol −/+; kontras tombol rendah di tema gelap | 27.1 |
| A2 izin WhatsApp menggantung | `whatsapp_gateway.py:475-500` berbeda dari Telegram dalam tiga hal: pending di-pop sebelum validasi, tidak melewati item yang sedang `active`, dan balasan tak terbaca atau kedaluwarsa menjadi deny diam-diam. Telegram memakai pola claim → finalize | 27.2 🔒 |
| A3 Appearance tidak sinkron | Tidak ada listener `storage` untuk kunci appearance (`lib/appearance.ts`, `main.tsx:16`); jendela side chat (`side-chat-window`) membaca nilai sekali saat dibuka | 27.3 |
| A4 STT `network` | `chat-composer.tsx:420-429` memakai `webkitSpeechRecognition`, yang butuh layanan Google dan gagal di Electron. Belum ada endpoint STT di backend | 27.4 🔒, 27.5 |
| B1 | `routes/settings.tsx:68` memasang bar `PaneNav` khusus pane Access | 30.1 |
| B2 | `routes/chat.tsx:912` selalu merender `AppToolbar` + `ChatToolbarActions`, juga di New Chat | 30.2 |
| B3 | `components/settings/kit.tsx:75-77` (garis luar `PaneCard`) | 30.1 |
| B4 | `SessionRail` memakai latar yang sama dengan transkrip | 30.2 |
| B5 | Judul dan kolom cari Settings ikut tergulir | 30.1 |
| B6 | `chat-dock.tsx:41`: composer di bawah transkrip, bukan mengambang | 30.2 |
| B7 | `components/settings/personal-section.tsx:5` mengimpor `RemembersCard` | 30.1 |
| B8 | `FileTypeIcon` sudah ada; `ChatFileResult` masih `FileText` | 30.4 |
| B9 | `AttachmentSquare` persegi besar tanpa nama berkas | 30.4 |
| B10, B11 | Kartu izin dan artifact terlalu besar/menyatu dengan latar | 30.3 (setelah primitif 29) |
| B12 | `chat-actions.tsx:132` `-ml-2` memotong ikon kiri | 30.2 |
| B13 | `app-sidebar.tsx:165`: resize tepi hilang; Bots/Recents belum accordion | 30.6 |
| C1 | Belum ada aset logo pihak ketiga terpusat; aturan `PROVENANCE` (sumber dan lisensi tiap logo) wajib | 30.5 |
| C1 (catatan) | Cakupan diperluas pemilik 2026-12-09 ke produk pihak ketiga (MCP, plugin, konektor, kartu Connect, layanan pencarian/token); lihat `docs/design/cakupan-logo-penyedia.md` bagian (d) | 30.5b |
| C2 | Pratinjau DOCX/XLSX asli butuh pustaka render; perlu spike lisensi dan ukuran | R.3 → 34.19a |
| C3 | Belum ada mode margin di transkrip; perlu mockup dulu | 30.8 ⏸ |
| C4 | `external_agents.py:65-84` hanya mendeteksi versi, tanpa cek terbaru atau pembaruan | 31.3 🔒, 31.4 |
| C5 | `context_usage.py:55` hanya memberi `used`/`limit`, tanpa rincian per sumber | 31.1 🔒, 31.2 |
| C6 | `ChatCalc` menampilkan semua chip variabel sekaligus | 30.7 |
| C7 | `apps/desktop/src/tray-menu.mjs`; daftar menu baru perlu disetujui pemilik | 31.5 ⏸ |
| C8 | `textSize` hanya preset; belum ada Ctrl+Scroll dan Custom | 28.4 |
| D1–D4 | Fase 28 lama belum punya kode (`terminal-pty.mjs`, `browser-tab.mjs` belum ada), jadi bisa ditulis ulang tanpa membuang kode. D4: `inspector/sources-card.tsx:125-128` membuka browser sistem; `browser_control.py` dan `browser-section.tsx` sudah ada | 34.3, 33.4, 34.7, 34.8 |
| E1, E2 | Dokumen saja | R.1, R.2 |
| F1–F6 | Belum ada tabel `bots`; migrasi tertinggi `0080`. `subagent_profiles` (0008) dan `routers/usage.py` sudah ada dan dipakai ulang | 35.x, 37.11b, 39.5b, 40.5b |
| G1 | Blok tema gelap `styles.css` L204-274; tema terang tidak disentuh | 28.0 ⏸, 28.1 |
| G2–G4 | `components/ui/button.tsx` hanya md/sm/page/icon; menu, dialog, popover, toast belum seragam | 29.1–29.4 |
| G5 | Font sekarang hanya Inter dan JetBrains Mono | 28.2 🔒, 28.3 |
| H1–H4 | Belum ada model tata letak tab; `settingsSize` belum punya `fullscreen` | 33.x, 28.4 |
| I1–I4 | Belum ada pane Terminal, Shortcuts, Bots; Knowledge baru punya Memory dan "Skills & tools" | 36.x |
| I5 | Computer Use butuh ADR keamanan; tujuh kelompok fitur Orca "jangan diadopsi" dicatat sebagai pagar | R.4 |

## 4. Aturan kerja

- Aturan [rencana-fase-25-34.md](rencana-fase-25-34.md) §3 berlaku: satu irisan satu PR, berhenti di PR, ⏸ = berhenti menunggu pemilik, 🔒 = tinjauan keamanan pemilik sebelum merge.
- Urutan fondasi ke permukaan: 27 (bug) → 28 (token, font) → 29 (primitif) → 30–31 (permukaan) → 33 (shell) → 34 (isi tab) → 35 (Bot) → 36 (settings). Irisan permukaan wajib memakai token dan primitif baru; jangan menambah gaya lokal yang menduplikasi primitif.
- 26c.3 (UI kartu Connect) dikerjakan setelah Fase 29 supaya langsung memakai primitif baru. Jalur backend 26c.2 → 26c.5 dan 26b.2 ∥ 26b.3 → 26b.9 berjalan paralel dengan 27–31 (berkas berbeda).
- Irisan UI: uji Electron terang dan gelap, lebar 720/1280/1920, oleh worker. Planner tidak menjalankan tes.
- Logo pihak ketiga (30.5) hanya dari sumber resmi; tiap berkas dicatat di `PROVENANCE.md` (sumber, lisensi, tanggal).

## 5. Fase dan irisan

### Fase 27 Bug kritis (rilis 1.13.0)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 27.1 | **A1 zoom gambar.** Urutan −, persen, +; kontras tombol memakai token | `components/chat-file-preview-panel.tsx` | Urutan dan kontras sesuai mockup di terang dan gelap | Vitest urutan tombol | S-l |
| 27.2 🔒 | **A2 izin WhatsApp.** Pola claim → finalize seperti `telegram_gateway.py`: validasi sebelum pop, lewati item `active`, balasan tak terbaca atau kedaluwarsa dibalas pesan jelas (bukan deny diam-diam) | `whatsapp_gateway.py` | Balasan `1` menyetujui kartu dan giliran lanjut | `test_whatsapp.py`: allow, deny, balasan tak dikenal, kedaluwarsa, dua kartu | S-m |
| 27.3 | **A3 sinkron Appearance.** Listener `storage` menerapkan ulang tema, ukuran, dan font di semua jendela, termasuk side chat | `lib/appearance.ts`, `main.tsx`, `side-chat-window.tsx` | Ubah Appearance di Settings langsung berlaku di jendela side chat | Vitest listener | S-l |
| 27.4 🔒 | **A4 backend STT.** `POST /api/stt` (audio webm/ogg, batas ukuran dan durasi) → transkrip lewat Gemini Flash memakai key pool; tanpa simpan audio | `routers/stt.py` *(baru)*, `provider_router.py` (pemakaian saja), `docs/api-endpoints.md` | Rekaman uji menjadi teks | Test endpoint: format, batas ukuran, tanpa kunci, galat penyedia | S-m |
| 27.5 | **A4 UI.** `MediaRecorder` menggantikan `webkitSpeechRecognition`; `Settings > Chat > Voice & Input` (bahasa, kirim otomatis) | `components/chat-composer.tsx`, `components/settings/chat-section.tsx` | Mikrofon berfungsi di Electron | Vitest; uji Electron | S-m |
| 27.9 | **Audit fase.** Uji live pemilik: izin dari WhatsApp, STT | dokumen | Lulus oleh pemilik | — | S-l |

### Fase 28 Token warna dan font (rilis 1.13.0)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 28.0 ⏸ | **Tabel kontras WCAG + `works-design.md`.** Palet Orca Dark (monokrom penuh) dipetakan ke token Works; matriks kontras teks/latar, BERHENTI untuk persetujuan | `docs/design/works-design.md` | Pemilik menyetujui tabel | — | S-l |
| 28.1 | **Palet tema gelap.** Hanya blok gelap `styles.css`; terang dan `tasku-light` tidak berubah | `styles.css`, `design-tokens.test.ts` | Semua token gelap sesuai tabel 28.0 | `design-tokens.test.ts` (kontras minimum) | S-m |
| 28.2 🔒 | **Paket font.** Geist, Geist Mono, Fira Code, Symbols Nerd Font Mono, Noto Sans Symbols 2 (JetBrains Mono tetap) dibundel lokal, lisensi dicatat | `apps/ui/package.json`, `styles.css`, `THIRD_PARTY_NOTICES.md` | Font termuat offline | Vitest pemuatan; cek lisensi | S-m |
| 28.3 | **Font sistem.** IPC daftar font OS + `FontAutocomplete` dengan pratinjau langsung di Appearance | `apps/desktop/src/main.mjs`, `preload.cjs`, `components/settings/font-autocomplete.tsx` *(baru)* | Font OS bisa dipilih dan langsung berlaku | Test IPC; Vitest | S-m |
| 28.4 | **Ukuran teks.** `textSize` per 1 px + preset Custom; Ctrl+Scroll mengubah ukuran; `settingsSize` mendapat `fullscreen` (H4); `theme-init.js` ikut supaya tanpa kedip | `lib/appearance.ts`, `components/settings/appearance-section.tsx`, `public/theme-init.js` | Ctrl+Scroll mengubah ukuran per 1 px; Full Screen Settings berfungsi | Vitest | S-m |
| 28.9 | **Audit fase.** | dokumen | — | — | S-l |

### Fase 29 Primitif UI (rilis 1.13.0)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 29.1 | **Tombol.** `Button`, `IconButton`, `ToolbarButton`, `ButtonGroup` skala 24/28/32/36 px | `components/ui/button.tsx` dan pemakai | Semua tombol memakai skala baru | Vitest varian | S-m |
| 29.2 | **Kontrol pilihan.** `Switch` (+ `pending`), `Checkbox` (+ `indeterminate`), `RadioGroup`, `Select`, `SegmentedControl` | `components/ui/*` | Settings memakai primitif ini | Vitest; aksesibilitas keyboard | S-m |
| 29.3 | **Menu, ContextMenu, popover, tooltip.** Menu tiga kepadatan, popover empat nada, tooltip terbalik | `components/ui/*` | Menu dan popover yang ada beralih ke primitif | Vitest | S-m |
| 29.4 | **Dialog dan toast.** `Dialog` tunggal; toast kanan bawah | `components/ui/*` | Dialog dan toast yang ada beralih | Vitest | S-m |
| 29.9 | **Audit fase.** Uji Electron terang dan gelap | dokumen | — | — | S-l |

### Fase 30 Polish permukaan (rilis 1.13.0)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 30.1 | **Settings:** B1 hapus `PaneNav` Access, B3 garis kartu lebih lembut, B5 judul dan cari sticky, B7 hapus `RemembersCard` | `routes/settings.tsx`, `components/settings/kit.tsx`, `personal-section.tsx` | Sesuai mockup | Vitest | S-m |
| 30.2 | **Shell chat:** B2 toolbar disembunyikan di New Chat, B4 latar `SessionRail`, B6 composer mengambang + fade, B12 `ChatActionBar` tanpa `-ml-2` | `routes/chat.tsx`, `components/chat-dock.tsx`, `chat-actions.tsx` | Sesuai mockup | Vitest; uji Electron | S-m |
| 30.3 | **Kartu chat:** B10 ramping `QuestionCard`, `ApprovalBlocks`, `RulePanel`; B11 latar `chat-artifact-*` | `components/question-card/*`, `components/chat-artifact-*.tsx` | Sesuai mockup | Vitest | S-m |
| 30.4 | **Berkas:** B8 `FileTypeIcon` di `ChatFileResult`; B9 tile lampiran persegi panjang + nama + klik pratinjau | `components/chat-file-result.tsx`, `AttachmentSquare` | Sesuai mockup | Vitest | S-m |
| 30.5 | **Logo pihak ketiga (C1)** di kiri nama pada mention, kartu, dan heading; aturan `PROVENANCE` | `assets/logos/*`, `PROVENANCE.md`, komponen logo | Semua penyedia punya logo resmi | Vitest pemetaan | S-m |
| 30.6 | **Sidebar (B13):** resize tepi 245 px bawaan, 190–360 px (KP-5, nilai pemilik dari mockup Obsidian), tersimpan; Bots/Recents accordion | `components/app-sidebar.tsx` | Lebar tersimpan; accordion berfungsi | Vitest | S-m |
| 30.7 | **ChatCalc (C6):** chip variabel tersembunyi sampai simbol rumus diklik | `components/chat-calc*.tsx` | Sesuai mockup | Vitest | S-l |
| 30.8 ⏸ | **Margin Explain (C3).** Langkah 1 mockup BERHENTI; langkah 2 kartu catatan margin + toggle di menu ⋯ | mockup, komponen transkrip | Pemilik menyetujui mockup, lalu fitur berfungsi | Vitest | S-m |
| 30.9 | **Audit fase.** | dokumen | — | — | S-l |

### Fase 31 Fitur mandiri (rilis 1.13.0)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 31.1 🔒 (selesai) | **Rincian konteks (C5) backend.** `context_usage.py` memberi rincian per sumber (sistem, tool, riwayat, lampiran, memori) | `context_usage.py`, skema respons | Rincian berjumlah sama dengan `used` | Test rincian | S-m |
| 31.2a (selesai) | **Mockup ContextCard stacked bar.** Disetujui pemilik (9 keputusan, semua rekomendasi); PR #924 | `docs/design/mockup-context-card.html` | Mockup disetujui | — | S-s |
| 31.2b (selesai) | **ContextCard stacked bar (UI).** Sesuai mockup; PR #926 | `components/inspector/context-card.tsx` | Sesuai mockup | Vitest | S-m |
| 31.3 🔒 (selesai) | **Cek versi + updater (C4) backend.** *(2026-12-10, KO-15: updater data-driven: sumber rilis dan perintah update per entri katalog 37.6c; Orca `agent-cli-update-agents.ts` mencakup 19 agent, sisanya (Gemini, Kiro, Droid, Cline, OpenClaw) dari ADR 40.0 atau "cek manual"; agent Registry memakai versi Registry 40.7)* *(2026-12-09, KO-12: salin pola Orca `src/main/agent-cli-update/` (rilis terbaru, syarat versi, kartu/toast/dialog gagal); dipakai ulang oleh 37.11c dan 36.1.)* Versi terbaru CLI/runtime dari sumber resmi; perintah pembaruan hanya atas klik pemilik, path dipin, tercatat di `audit_log` | `external_agents.py`, router terkait | Versi dan status pembaruan tampil benar | Test tanpa jaringan, versi lama/baru | S-m |
| 31.3b (selesai) | **Updater agen lain.** Updater untuk codex, ollama, lmstudio; PR #922 | `external_agents.py` | Versi + update tiap program | Test tanpa jaringan | S-m |
| 31.3c (selesai) | **Pembaruan aman katalog aturan Ponytail/Caveman (backend).** UI di 31.4; PR #925 | `prompt_rules.py`, `routers/prompt_rules.py` | Pratinjau, update, reset aman | Test tanpa jaringan | S-m |
| 31.3d (selesai) | **Pratinjau diff penuh.** Pratinjau mengembalikan `diff`/`truncated`; apply ditolak `diff_too_large` bila terpotong; PR #928 | `prompt_rules.py` | Diff penuh tampil, terpotong ditolak | Test | S-s |
| 31.4a (selesai) | **Mockup Settings > Desktop, kartu Dependencies (C4).** Disetujui pemilik; PR #927 | `docs/design/mockup-settings-desktop-deps.html` | Mockup disetujui | — | S-s |
| 31.4b (selesai) | **UI Settings > Desktop, kartu Dependencies.** Sesuai mockup; PR #929 | `components/settings/desktop-section.tsx`, `components/settings/dependencies-card.tsx` | Sesuai mockup | Vitest | S-m |
| 31.5 (selesai) | **Tray (C7).** Daftar menu disetujui pemilik (Usulan A), lalu `tray-menu.mjs` | `apps/desktop/src/tray-menu.mjs` | Menu baru berfungsi; PR #930 | Test unit menu | S-m |
| 31.9 | **Audit fase.** Lalu rilis 1.13.0 di 32.8 | dokumen | — | — | S-l |
| 31.9b | **UI: reset `read` pada pratinjau baru + tes stale→reload (S1).** Lihat [audit-fase-31.md](audit-fase-31.md) | `dependencies-card.tsx` | Gerbang gulir tidak bocor setelah Preview again | Vitest | S-s |
| 31.9c | **Sinkron dokumen (S4).** PLAN, mockup-acuan, rencana, cakupan-logo, works-design A11, api-endpoints | dokumen | Tidak ada status usang | — | S-s |
| 31.9d | **Keputusan pemilik + kode kecil:** ambang konteks, docstring invarian, copy "auto-compact" (S2, R10, R12) | `context_usage.py`, UI | Sesuai keputusan | Test | S-m |
| 31.9e | **Lisensi logo (S3):** teks MIT/Apache-2.0 + NOTICE di `THIRD_PARTY_NOTICES.md`, checklist rilis | `THIRD_PARTY_NOTICES.md` | Pemberitahuan lengkap | — | S-s |
| 31.9f | **Backend:** `detail` penjaga injeksi, `re.ASCII` SEMVER, `_clean_output`, tolak update saat agen Claude berjalan (S5, R1-R3) | `prompt_rules.py`, `external_agents.py` | Sesuai audit | Test | S-m |
| 31.9g | **Infrastruktur tes:** cek versi dependensi, pagar jaringan, venv per worktree (§6) | `run_offline_tests.py` | Sesuai audit | — | S-m |
| 31.9h | **Catatan rendah** (R5, R8, R12, R13, audit 30 R1) | beragam | Sesuai audit | Test | S-m |

### Fase 33 Workspace shell (rilis 1.13.1)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 33.0 ⏸ (selesai) | **Revisi ADR PR #855.** Tata letak = tab workspace (KP-3, KP-4); D-1..D-12 dan E-1..E-8 tetap. Mockup acuan `mockup-works-unified.html`. PR #961, O-1..O-6 diterima 2026-12-13 | `docs/ARCHITECTURE.md` | Pemilik menyetujui | — | S-m |
| 33.1 (selesai, PR #963) | **`WorkspaceLayoutModel` murni.** Tujuh jenis tab, `TabGroupLayoutNode`, MRU `recentTabIds[]`, simpan/restore aman (terminal tidak dijalankan ulang, browser tidak memuat ulang otomatis) | `lib/workspace/*` *(baru)* | Model lulus uji tanpa UI | Vitest model: buka, tutup, pindah, split, restore | S-m |
| 33.2 (selesai, PR #964) | **`WorkspaceTabBar` dasar.** Home tersemat, strip, tutup (klik tengah), urut ulang, Ctrl+Tab | `components/workspace/*` *(baru)* | Tab bisa dibuka, ditutup, diurutkan | Vitest; uji Electron | S-m |
| 33.3 (selesai, PR #965) | **Split dan kolase (F5).** Drag-to-split, resize tepi, preset 4×1, 2×2, 1+3, 2×1, 1×2 (1–4 pane) | `components/workspace/*` | Sesuai mockup | Vitest; uji Electron | S-m |
| 33.4 (selesai, PR #966) | **Menu `+` tiga lapis (D2, H3), `TabTypeRegistry`, & ikon dinamis chip tab semua kondisi.** Omnibox (tab, URL, berkas, Bot), baris ikon `Create tab` yang bisa diatur (`localStorage`), konteks Bot vs CLI, SSOT ikon chip tab (7 jenis + shell SVG + favicon lokal + `FileTypeIcon`) | `lib/workspace/tab-registry.ts`, `components/workspace/{new-tab-menu.tsx,tab-meta.tsx}` | Semua jenis tab terdaftar diluncurkan dari menu | Vitest registry, menu, ikon; uji Electron | S-m |
| 33.5 (selesai, PR #967) | **Hover card, ContextMenu tab, warna tab.** Termasuk "Pop out to window" untuk side chat (KP-4) | `components/workspace/*` | Sesuai mockup | Vitest; uji Electron | S-m |
| 33.6 (selesai, PR #968) | **`ChatLandingState` & `WorkspaceLandingFrame`.** Kerangka terpusat bersama, 4 chip `KU-1` + fokus & kursor akhir, slash/mode/model + `DockHint`, responsif split pane sempit, pratinjau kosong `WorkspaceInactiveChatPane`, sembunyi/tampil aksi kanan `WorkspaceTabBar` | `components/chat-landing-state.tsx`, `components/chat-composer.tsx`, `components/workspace/*`, `routes/chat.tsx`, `styles.css` | Sesuai mockup | Vitest; uji Electron | S-l |
| 33.9 (audit selesai, PR dibuka) | **Audit fase.** Laporan [audit-fase-33.md](audit-fase-33.md) (`0` Kritis, `0` Tinggi, `5` S, `7` R; rekomendasi irisan kecil `33.9b` paralel `34.1`) | `docs/design/audit-fase-33.md`, `docs/status/fase-33-9-audit.md` | PR audit dibuka | — | S-l |

### Fase 34 Isi tab workspace (rilis 1.13.1)

Isi lama Fase 28 (tabel di rencana-fase-25-34.md "Fase 34") tetap menjadi acuan isi; perbedaannya: semua UI menjadi tab di `WorkspaceTabBar`, bukan panel `chat-side-chat.tsx`.

| Irisan | Isi | Asal | Sesi |
|---|---|---|---|
| 34.1 🔒 | Tool penuh di side chat (backend: KS-1, KS-4, D-1, D-3/O-1, D-4, D-5, D-8, D-9, D-11; status: **merge, PR #971**) — [status/fase-34-1-side-chat-tools.md](../status/fase-34-1-side-chat-tools.md) | lama 28.1 | S-h |
| 34.2 🔒 | `send_to_main` + kartu "From side chat" + ActionArtifact (PR #855; backend KS-2, KS-3, D-2, D-6, D-7, D-10, D-12; status: **merge, PR #973**, [status/fase-34-2-send-to-main.md](../status/fase-34-2-send-to-main.md)) | lama 28.2, 28.2b | S-h |
| 34.3 (merge, PR #976) | Side chat sebagai jenis tab; drawer `SidePanel` dipensiunkan; pop out ke jendela OS tetap (D1, KP-4) | lama 28.3, 28.4 | S-m |
| 34.4 🔒 (merge, PR #977: [status](../status/fase-34-4-terminal-pty.md)) | Mesin terminal desktop `node-pty` | lama 28.5 | S-h |
| 34.5 | Tab terminal xterm (status: **merge, PR #978**, [status/fase-34-5-terminal-tab.md](../status/fase-34-5-terminal-tab.md)) | lama 28.6 | S-m |
| 34.5b 🔒 | Server hook + status agent di terminal (KO-2) (status: **merge, PR #979**, [status/fase-34-5b-agent-hooks.md](../status/fase-34-5b-agent-hooks.md)) | baru 2026-12-09 | S-h |
| 34.5c | Agent CLI (Claude Code, Codex, Antigravity) di tab terminal + chip status (KO-2) (status: **merge, PR #981**, [status/fase-34-5c-agent-cli-terminal.md](../status/fase-34-5c-agent-cli-terminal.md)) | baru 2026-12-09 | S-m |
| 34.6 🔒 | Tab browser `WebContentsView` (wajib sinkronisasi bounds/visibilitas `WebContentsView` terhadap overlay DOM: menu `+`, `TabContextMenu`, modal Settings) | lama 28.7 (status: **merge, PR #982**, [status/fase-34-6-browser-tab.md](../status/fase-34-6-browser-tab.md)) | S-h |
| 34.7 | Halaman tab baru + Suggested Web + menu ⋯ (D3) (status: **merge, PR #984**, [status/fase-34-7-browser-new-tab.md](../status/fase-34-7-browser-new-tab.md)) | lama 28.7b | S-m |
| 34.8 🔒 | **Works Browser di tab (D4):** browser agent (`browser_control.py`) dan klik `SourcesCard` (`inspector/sources-card.tsx:125-128`) membuka tab browser Works, bukan browser sistem; `browser-section.tsx` mengatur bawaan | merge, PR #986 (bagian tautan `SourcesCard`; navigasi browser agent di 34.9c): [status/fase-34-8-browser-link-target.md](../status/fase-34-8-browser-link-target.md) | S-h |
| 34.9 🔒 | Grab element + Draw on screenshot | lama 28.7c | S-h |
| 34.10 🔒 | Impor bookmark (PR #855) | lama 28.7e | S-m |
| 34.11 🔒 | Run code block = terminal di kartu | lama 28.8 | S-h |
| 34.12 ⏸🔒 | Spike Picker Google Drive di tab browser | lama 28.7d | S-h |
| 34.13 ⏸ | ADR impor cookie (PR #855) | lama 28.7f | S-m |
| 34.14 🔒 | Impor cookie (PR #855) | lama 28.7g | S-h |
| 34.15 | Audit + dokumen + uji live + rilis 1.13.1 | lama 28.9 | S-m |
| 34.18a 🔒 | Baca dan pantau berkas dari disk untuk tab `file-preview`: IPC baca-saja, akses diputuskan backend, berkas di luar folder lewat dialog ([rencana-pratinjau-berkas-tab.md](rencana-pratinjau-berkas-tab.md) §5–§6) | permintaan pemilik 2026-12-23 | S-h |
| 34.18b | Isi tab berkas: penampil bersama dari modal, bagian atas, keadaan galat, muat ulang otomatis (setelah 34.18a) | permintaan pemilik 2026-12-23 | S-l |
| 34.18c | Tab sementara pola Orca, tautan berkas dan "Open in tab", loncat ke baris, tampilan Changes (setelah 34.18b) | permintaan pemilik 2026-12-23 | S-m |
| 34.18d | Alat baca: cari, Outline, tautan dan gambar relatif, front matter, word wrap (setelah 34.18c) | permintaan pemilik 2026-12-23 | S-m |
| 34.19a | Uji pustaka tampilan dan edit Office di Electron: kemiripan, ukuran, memori, jaringan, simpan ulang (setelah 34.18d; menggantikan R.3; [rencana-office-asli-edit.md](rencana-office-asli-edit.md) §6) | permintaan pemilik 2026-12-24 | S-h |
| 34.19b | Tampilan asli Word, Excel, CSV, PowerPoint di tab dan modal (setelah 34.19a) | permintaan pemilik 2026-12-24 | S-h |
| 34.19c 🔒 | Simpan aman dari tab: IPC `file:save`, cadangan dulu, tolak bila berkas berubah, versi sebelumnya (setelah 34.19b) | permintaan pemilik 2026-12-24 | S-h |
| 34.19d | Edit Word di tab (setelah 34.19c) | permintaan pemilik 2026-12-24 | S-h |
| 34.19e ⏸ | Edit Excel dan CSV; berhenti untuk keputusan pemilik berdasarkan 34.19a (setelah 34.19d) | permintaan pemilik 2026-12-24 | S-h |
| 34.19f | Audit 34.19 | permintaan pemilik 2026-12-24 | S-m |

### Fase 35 Bot inti + Tim Bot (rilis ditentukan pemilik)

*(Revisi 2026-12-17, Tim Bot: Bot dikelompokkan per Team dengan Boss sebagai orchestrator, setelan dan layout per Team, sinyal lintas Team, isi otomatis, galeri foto. Keputusan TB-1 sampai TB-15 dan alasannya di [rencana-tim-bot.md](rencana-tim-bot.md); mockup [mockup-tim-bot.html](mockup-tim-bot.html) dan suplemennya [mockup-tim-bot-suplemen.html](mockup-tim-bot-suplemen.html) (menunggu persetujuan). Tempelan audit 35.5b, 35.6b, 35.6c, 35.7b, 35.8 tetap di [rencana-fase-31b-31d.md](rencana-fase-31b-31d.md) dan kini berlingkup per Team.)*

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 35.0 ⏸ | ADR Bot + Tim: skema `bot_teams`, `bot_team_docs`, `bots.team_id`, `conversations.team_id`, pewarisan, memori tiga lapis, layout per tim, sinyal lintas tim, penomoran migrasi | `docs/ARCHITECTURE.md` | Pemilik menyetujui ADR + mockup | — | S-m |
| 35.1 🔒 | Migrasi `0085_bots_teams` (atau nomor kosong berikutnya) (menggantikan `0081_bots`): tim, bot, dokumen, avatar store; isi tim Umum; backfill `team_id` | `store/migrations/0085_bots_teams.sql`, `store/bots.py`, `store/bot_teams.py` | Naik/turun; data lama masuk Umum | `test_migration_upgrade.py` | S-m |
| 35.2 🔒 | `bot_policy` dengan pewarisan global → tim → bot (izin, folder, whitelist, mesin, gaya, budget) | `bot_policy.py`, `chat_pipeline/` | Bot tidak bisa melebihi batas timnya | Test kebijakan, injeksi | S-h |
| 35.3 🔒 | API CRUD tim + bot, Duplikat/Pindah, ekspor/impor templat tim `.md`, impor `~/.orca/bots` ke tim yang dipilih | `routers/bots.py`, `routers/bot_teams.py` | CRUD dan impor berfungsi | Test API, path traversal | S-h |
| 35.3b 🔒 | Prompt bot memuat memori tiga lapis; catatan tim dikutip sebagai catatan (pola 31c) | `prompt_builder.py`, `memory_*.py` | Isolasi antar tim terbukti | Test: tim A tidak membaca catatan tim B | S-m |
| 35.3c 🔒 | Profil **Boss** per Team (TB-12–TB-14): dibuat otomatis bersama Team, tidak bisa dihapus, Soul bawaan orchestrator, tanda `is_boss`, tidak bisa mengubah anggota atau memanggil Boss lain | `store/bot_teams.py`, `routers/bot_teams.py`, `bot_policy.py` | Tiap Team (termasuk Umum) punya tepat satu Boss | Test: hapus Boss ditolak; Boss tidak bisa menyentuh Team lain | S-m |
| 35.4 🔒 | `bot_id` + `team_id` di jobs/webhooks/workflows/Inbox; budget per tim di `budget_guard`; bisu/jam tenang dan kanal per tim; `/tim` di kanal | store terkait, `routers/inbox.py`, `budget_guard.py`, gateway kanal | Pekerjaan tercatat per tim; budget tim menahan run | Test budget tim, routing kanal | S-h |
| 35.4b | Layout per tim: kunci `works.workspaceLayout.v1:<teamId>`; kunci lama dipindah ke Umum; ganti tim memulihkan layout tanpa mematikan tab latar | `lib/workspace/persistence.ts`, `lib/workspace/model.ts` | Grid pulih per tim; terminal tim lain tetap hidup | Vitest persistence + migrasi kunci | S-m |
| 35.5 | Daftar Team di sidebar (avatar, nama, waktu, pesan terakhir, titik belum dibaca; pin/unpin, urutan, rail 64px) + accordion bot di bawah Team; klik Team = ganti Team aktif dan layout | `components/app-sidebar.tsx`, `components/bots/team-list.tsx` *(baru)*  `components/app-sidebar.tsx`, `components/bots/team-switcher.tsx` *(baru)* | Sesuai mockup layar 1 | Vitest | S-m |
| 35.5d | Sinyal lintas tim: titik cahaya di avatar bot dan di avatar Team saat terlipat (`attention > unread > working`); toast "Tim X · Bot Y butuh tinjauan" + tombol Buka. *(revisi 2, 2026-12-17)* Worker tampil di bawah bot (lencana agent: Claude Code, Codex, Gemini CLI, Works; menit berjalan; menunggu izin = oranye), baris Team menampilkan jumlah yang bekerja, popover **Activity** berisi semua worker lintas tim dengan Stop/Approve tanpa pindah tim. Data worker dari store orkestrasi 39.1a; sebelum 39 merge hanya status bot yang tampil | `components/bots/*`, toast yang ada | Sesuai mockup layar 1 (Simulate) | Vitest event tim tidak aktif | S-m |
| 35.6 | `CreateTeamModal` + `CreateBotModal` (pilih tim) + `BotFirstScreen` | `components/bots/*` | Sesuai mockup layar 1 (tombol +) | Vitest | S-m |
| 35.6f 🔒 | Galeri foto profil ([rencana-tim-bot.md](rencana-tim-bot.md) §7): 10 templat + manifest, pemilih foto, unggah + crop, encode ulang WebP di renderer; *(TB-15)* GIF/WebP animasi/MP4/WebM maks 5 detik, 2 MB, tanpa suara, dengan poster frame pertama | `apps/ui/src/assets/bot-avatars/*` *(baru)*, `components/bots/avatar-picker.tsx` *(baru)*, `routers/bots.py` | Sesuai mockup layar 7; SVG/berkas palsu ditolak | Vitest picker; test API magic bytes, ukuran | S-m |
| 35.6g *(baru 2026-12-30; merge PR #1228)* | **Avatar tanpa bingkai**: 30 avatar templat transparan (20 baru, 10 lama tanpa latar); bingkai gradasi hanya untuk inisial. Rincian: [rencana-avatar-tanpa-bingkai.md](rencana-avatar-tanpa-bingkai.md) | `apps/ui/src/assets/bot-avatars/*`, `components/bots/bot-avatar.tsx`, `components/bots/avatar-picker.tsx`, enam tempat pemakai | Sesuai [mockup](mockup-avatar-tanpa-bingkai.html); tidak ada bingkai saat gambar tampil | Vitest; uji interaksi 35.6f | S-m |
| 35.6h *(baru 2026-12-30)* | **Avatar bergerak**: 40 avatar animasi menggantikan 30 avatar templat; id lama dipetakan tanpa migrasi; gambar diam saat Reduce motion. Rincian: [rencana-avatar-tanpa-bingkai.md §8](rencana-avatar-tanpa-bingkai.md) | `scripts/build-bot-avatars.py`, `assets/bot-avatars/*`, `bot-avatar.tsx`, `avatar-picker.tsx` | Sesuai §8 | Vitest, pytest terfokus, Electron | S-m |
| 35.6d 🔒 | Isi dari deskripsi: `POST /bot-teams/draft`, JSON tervalidasi, layar tinjau + Simpan sekali; foto dipilih sesuai tag peran | `routers/bot_teams.py`, `bot_team_drafter.py` *(baru)*, `components/bots/team-draft-review.tsx` *(baru)* | Sesuai mockup layar 4; Full access tidak pernah muncul | Test draf: tool tak terpasang ditolak, izin > Auto diturunkan, folder terproteksi ditolak | S-h |
| 35.6e 🔒 | Wawancara chat pertama: kickoff bot baru + tool `propose_bot_config` → kartu diff | `bot_kickoff.py` *(baru)*, `tool_registry.py`, kartu chat | Sesuai mockup layar 6 | Test: tanpa persetujuan tidak ada perubahan | S-m |
| 35.7 | Settings > Tim & Bot: halaman tim (identitas, bawaan, izin, folder, budget, notifikasi, kanal, templat) + tab bot dengan tanda diwarisi/ditimpa + Reset | `components/settings/bots-section.tsx`, `team-section.tsx` *(baru)* | Sesuai mockup layar 2–3 | Vitest | S-m |
| 35.8b *(diperluas)* | Katalog templat tim + bot berbentuk paket; disalin sekali | `bot_templates/` *(baru)*, `components/bots/template-gallery.tsx` *(baru)* | Sesuai mockup layar 5 | Test salin sekali; jadwal mati | S-m |
| 35.8c 🔒 | Bot mengusulkan bot: tool `propose_bot` → kartu Create (batas usulan harian dihapus atas keputusan pemilik 2026-12-25) | `tool_registry.py`, kartu chat, `routers/bots.py` | Sesuai mockup layar 6 | Test: tanpa klik Create tidak ada bot | S-m |
| 35.9 | Audit fase `securitymaxxing:llm`: pewarisan, isolasi memori, Full access per tim, draf AI, `propose_*` | dokumen | — | — | S-m |
| 35.10 ⏸ | ADR ruang tim (Orca Bot group: `replyMode` bot/all/mentions, thread, batas oper Bot↔Bot selaras Fase 39) | `docs/ARCHITECTURE.md` | Pemilik menyetujui | — | S-m |
| 35.11 🔒 | Ruang tim: satu chat tim, balasan sesuai `replyMode`, Stop per bot | `routers/bot_teams.py`, `components/bots/team-room.tsx` *(baru)* | Narator → video → auditor saling oper di satu ruang | Test replyMode, Stop | S-h |

### Fase 36 Settings pendukung (rilis ditentukan pemilik)

> **Permintaan pemilik 2026-12-22 (Settings layar penuh):** 36.0a mengganti dialog Settings dengan halaman penuh. Ini mencabut keputusan "modal layar penuh" di `ARCHITECTURE.md` §15.2. Urutannya sebelum 36.0b, 36.0c, 36.3, dan 36.6 karena semuanya menyentuh halaman Settings. Acuan perilaku: Orca `e356bd35`, `components/settings/navigation/SettingsSidebar.tsx`, `use-settings-keyboard-navigation.ts`, dan `components/settings/page/settings-page-renderer.tsx`.

> **Permintaan pemilik 2026-12-23 (pemilih kanal Recents):** 36.0f memakai desain D "Garis bawah" dari mockup [mockup-pemilih-kanal-recents.html](mockup-pemilih-kanal-recents.html). Dikerjakan sesudah PR #1091 merge.

> **Permintaan pemilik 2026-12-22 (zoom UI dan transkrip):** 36.0d dan 36.0e meniru Orca `704b07bb`. Urutannya setelah 36.0a dan sebelum 36.0b.
> - **Works sekarang:** `Ctrl+Scroll` selalu mengubah teks transkrip, di mana pun fokusnya (`handleTextSizeWheel`, `lib/appearance.ts`). `Ctrl` `+`/`-`/`0` memakai role zoom Electron (`app-menu.mjs`) dan tidak punya pengaturan di Settings. "Interface text size" hanya punya tiga ukuran (`lib/ui-size.ts`).
> - **Orca:** `Ctrl+Scroll` dan `Ctrl` `+`/`-`/`0` menjadi satu perintah. Targetnya dipilih dari fokus, bukan dari posisi kursor (`app-shell/chrome/resolve-zoom-target.ts`). Fokus di chat mengubah teks chat 1 px. Fokus di sidebar, Settings, atau halaman lain mengubah zoom UI 0,5 level (faktor 1,2 per level, batas -3 sampai 5, sekitar 58%–249%).
> - **Keputusan pemilik (mockup 36.0d disetujui):** "Interface text size" diganti "UI zoom", karena keduanya mengatur hal yang sama. Pilihan lama dipindahkan: Small ke 91%, Default ke 100%, Large ke 110%.

> **Revisi 2026-12-22 (disetujui pemilik):** set up awal (36.0b, 36.0c, 36.6–36.6h) dikerjakan pertama, langsung setelah Fase 35. Checklist pindah dari Diagnostics ke sidebar dan Settings › Mulai di sini. Rincian: [rencana-setup-awal.md](rencana-setup-awal.md); mockup: [mockup-setup-awal.html](mockup-setup-awal.html). 36.0b ada di [rencana-fase-31b-31d.md](rencana-fase-31b-31d.md).

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 36.0a *(baru)* | **Settings layar penuh (pola Orca).** Mockup: [mockup-settings-fullscreen.html](mockup-settings-fullscreen.html), disetujui pemilik 2026-12-22. Settings menjadi halaman yang mengisi seluruh jendela dan menggantikan `AppSidebar` selama terbuka. Hapus sudut membulat, garis tepi, bayangan, jarak 16 px, overlay, `SettingsBackdrop`, dan tombol X. Header Settings 48 px menyatu dengan strip kontrol jendela: "Back to app" di sidebar Settings, posisi panel di kanan, dan area kosongnya tetap bisa menggeser jendela. Di lebar sempit daftar panel menjadi panel samping. Fokus awal di Search settings. Urutan Esc: menu atau dialog, pencarian, panel samping, lalu kembali ke halaman sebelumnya. Chat, terminal, dan tab browser yang berjalan tetap hidup. Tautan `?section=` dan `?seg=`, fokus kembali ke pemicu, dan tampilan 720 px tetap berfungsi | `routes/settings.tsx`, `routes/__root.tsx`, `styles.css`; perbarui `ARCHITECTURE.md` §15.2 dan `works-design.md`; tes Electron yang mencari dialog Settings | Sesuai mockup; tidak ada bagian halaman lain yang terlihat di belakang Settings | Vitest + Electron (terang/gelap, 720 dan 1280, terminal tetap hidup) | S-m |
| 36.0d *(baru)* | **Zoom UI (salin pola Orca).** Mockup: [mockup-zoom-ui.html](mockup-zoom-ui.html), disetujui pemilik 2026-12-22: baris "UI zoom" di Appearance (tombol kurang, persen, tambah, Reset) dan penanda "UI Zoom 110%" di tengah layar yang hilang sendiri setelah 1,5 detik. Level disimpan dan dipasang lagi saat Works dibuka tanpa kedip. Tinggi tombol jendela dan strip 48 px menyesuaikan zoom. Posisi tab browser dihitung dari piksel CSS ke piksel jendela; sekarang nilainya diteruskan tanpa konversi. Jendela side chat dan chat pop-out ikut level yang sama. IPC hanya menerima angka dalam batas | `apps/desktop/src/main.mjs`, `theme.mjs`, `preload.cjs`, `apps/ui/src/lib/ui-zoom.ts` *(baru)*, `lib/ui-size.ts`, `public/theme-init.js`, `browser-tab-pane.tsx`, `appearance-section.tsx` | Sesuai mockup; tombol jendela dan tab browser tetap pas di 58%, 100%, dan 249% | Node + Vitest + Electron (posisi tab browser, buka ulang aplikasi) | S-m |
| 36.0e *(baru)* | **Satu perintah zoom menurut fokus (salin pola Orca).** `Ctrl+Scroll` dan `Ctrl` `+`/`-`/`0` memakai jalur yang sama. Fokus di chat atau composer: teks transkrip ±1 px, `Ctrl+0` kembali ke 16 px, batas 10–28 tetap. Fokus di sidebar, Settings, dan halaman lain: zoom UI. Klik di area transkrip memindahkan fokus ke chat. Fokus di tab browser: zoom halaman itu. Fokus di terminal atau penampil berkas: transkrip dan UI tidak berubah. Jeda 50 ms untuk pinch trackpad tetap. Menu View memakai perintah yang sama. Di peramban remote, zoom selain chat dibiarkan ke peramban | `apps/ui/src/lib/zoom-target.ts` *(baru)*, `lib/appearance.ts`, `apps/desktop/src/main.mjs` (`zoom-changed`), `app-menu.mjs`, `app-commands.json` | Tiap target berubah sendiri tanpa menggeser yang lain; scroll biasa tidak terganggu | Vitest per target + Electron (roda nyata, tombol, fokus berpindah) | S-m |
| 36.0f (selesai) | **Pemilih kanal di Recents (desain D "Garis bawah").** Mockup: [mockup-pemilih-kanal-recents.html](mockup-pemilih-kanal-recents.html), disetujui pemilik 2026-12-23. Ganti `SegmentedControl` varian `compact` dengan baris berjarak sama rata: teks "All" lalu ikon kanal, tanpa kotak dan tanpa latar. Yang aktif: ikon dan teks berwarna teks utama, dengan garis bawah 2 px; satu garis tipis memisahkan baris dari daftar chat. Hanya kanal yang punya chat yang tampil, seperti sekarang. Tiap ikon punya tooltip dan nama aksesibel; tetap satu grup pilihan yang bisa dipakai lewat papan ketik. Tidak ada teks terpotong pada lebar sidebar 190–360 px di semua tema dan kontras tinggi. Mencabut keputusan 26.0 (2026-12-03) tentang varian `compact`; `works-design.md` dibetulkan saat irisan dikerjakan, sesudah PR #1091 merge | `components/sidebar-recents.tsx`, `components/ui/segmented-control.tsx` (bila perlu), `docs/design/works-design.md` | Sesuai mockup D; penyaringan tidak berubah; screenshot terang, gelap, dan krem pada 190, 245, dan 360 px disetujui pemilik | Vitest (urutan pilihan, aria, tooltip, papan ketik, kanal kosong disembunyikan) + Electron | S |
| 36.0g *(baru)* | **Jenis status untuk ikon sidebar.** Backend mengirim `waiting_kind` (bertanya atau minta izin) dari `pending_tool_calls`, tanpa migrasi; "gagal" menjadi keadaan sendiri dan tidak lagi tampil sebagai "belum dibaca". Rincian: [rencana-ikon-status-sidebar.md](rencana-ikon-status-sidebar.md) §4 | `services/agent/store/activity.py`, `services/agent/routers/inbox.py`, `lib/cross-team-signals.ts`, `lib/conversation-status.ts` | Enam keadaan dan prioritasnya benar; toast dan jam tenang tidak berubah | pytest + Vitest | S-m |
| 36.0h *(baru)* | **Ikon status menggantikan lampu berpijar.** Mockup: [mockup-ikon-status-sidebar.html](mockup-ikon-status-sidebar.html), disetujui pemilik 2026-12-23. Satu komponen `StatusIcon` di Team, Bot, rail, Recents, tab, Activity, dan arsip. Bertanya, minta izin, gagal, dan belum dibaca bergerak khas; bekerja berputar; gerak dikurangi = diam | `components/ui/status-icon.tsx` *(baru)*, `team-list.tsx`, `sidebar-recents.tsx`, `tab-meta.tsx`, `cross-team-activity-popover.tsx`, `conversation-status-dot.tsx`, `styles.css` | Sesuai mockup, termasuk gerak dan gerak dikurangi | Vitest + Electron terang dan gelap, 1280 dan 720 | S-m |
| 36.0i *(baru 2026-12-31)* | **Perapian Settings › Desktop.** Kode versi pendek, dua kartu External programs dan Prompt rules, sakelar gambar web pindah ke Settings › Chat, Advanced dihapus. Mockup: [mockup-settings-desktop.html](mockup-settings-desktop.html). Rincian: [rencana-settings-desktop.md](rencana-settings-desktop.md) | `desktop-section.tsx`, `dependencies-card.tsx`, `chat-section.tsx` | Sesuai mockup; semua fungsi lama tetap ada | Vitest; Electron terang dan gelap, 720/1280 | S-m |
| 36.0c *(baru)* | Terjemahan sidebar, chat, dan Settings (SA-2); boleh dipecah per area | Komponen area itu | Tidak ada teks English tersisa di tiga area saat bahasa Indonesia | Vitest + pemeriksaan teks lepas | S-l |
| 36.1 | **Settings > Terminal** + Quick Commands (I1) | `components/settings/terminal-section.tsx` *(baru)* | Sesuai mockup | Vitest | S-m |
| 36.2 🔒 | **Settings > Shortcuts:** registry, remap, deteksi konflik (I1) | `lib/shortcuts/*` *(baru)*, pane baru | Remap berlaku; konflik ditolak | Vitest | S-m |
| 36.3 | **Perluasan 5 pane (I2):** Appearance (Workspace & Tabs, Editor & Diff KP-7; sidebar nav dipindah ke 36.11, 2026-12-24), Chat, Bots, Browser & vault, Desktop | pane terkait | Sesuai mockup | Vitest | S-m |
| 36.4 | **Galeri Artifacts di Knowledge (I3)** | `routes/knowledge.tsx` | Artifact lintas chat tampil | Vitest | S-m |
| 36.5 | **Activity insights** di Usage & budget (I4): baris membuka halaman sendiri, 30 hari bawaan, tanpa jumlah persetujuan (keputusan pemilik 2026-12-30, [rencana](rencana-statistik-aktivitas.md)) | pane Usage | Sesuai mockup B | Vitest | S-m |
| 36.6 *(diperluas)* | Status set up di `app_settings` + API; checklist di sidebar dan Settings › Mulai di sini *(2026-12-26, Fase 31e: pilihan bahasa jawaban ditambahkan setelah mockup 31e.10. [rencana-agent-context.md](rencana-agent-context.md))* | `store/app_settings.py`, `routers/inbox.py`, `components/setup-guide/*` *(baru)* | Centang cocok dengan §5; sembunyi/tampil tersimpan | Python + Vitest | S-m |
| 36.6c 🔒 *(baru)* | Kerangka wizard + langkah 1–2: buka/lanjut/lewati, pengguna lama, kunci API | `components/onboarding/*` *(baru)* | Sesuai mockup; kunci tidak masuk log atau status set up | Vitest + Python | S-l |
| 36.6c2 🔒 *(baru)* | Bagian agen eksternal di langkah 2 (§4b) + lima logo provider | `components/onboarding/*`, `external_agents.py`, `assets/logos/*`, `provider-logo.tsx` | Tiga keadaan agen benar; setiap provider dan agen yang tampil punya logo; tidak ada token agen yang dibaca | Vitest (provenance) + Python + Electron | S-m |
| 36.6d *(baru)* | Langkah 3, 4, dan 6 | `components/onboarding/*` | Pilihan sama dengan nilai di Settings | Vitest + Electron | S-m |
| 36.6e *(baru)* | Langkah 5: templat dan draf tim | `components/onboarding/*`, `components/bots/*` | Draf ditinjau sebelum disimpan | Vitest | S-m |
| 36.6f *(baru)* | Tur: mesin panel + lima tur §6 | `components/tours/*` *(baru)* | Aturan sekali per tur dan satu per sesi terpenuhi | Vitest + Electron | S-m |
| 36.6g 🔒 *(baru)* | Pulihkan dari berkas cadangan luar: dialog di main process, salin ke `backups/`, lalu `restore_bundle` | `apps/desktop/src/*`, `routers/backups.py` | Berkas rusak ditolak; renderer tidak mengirim path bebas | Python + Electron | S-m |
| 36.6h *(baru)* | Uji pemasangan bersih: komputer baru, tutup di tengah, pengguna lama, dua bahasa, 720 px | Dokumen | Semua skenario tercatat | Electron oleh worker | S-m |
| 36.7 🔒 | **Privacy & Security Guard** di Approvals & safety (I4) | pane Approvals & safety | Sesuai mockup | Vitest | S-m |
| 36.10a 🔒 *(baru 2026-12-24)* | **Pembaca proses.** Baca daftar proses Windows tanpa PowerShell, gabungkan dengan PID milik Works, susun per Team dan chat. Rincian: [rencana-resource-manager.md](rencana-resource-manager.md) | `services/agent/`, `routers/`, `apps/desktop/src/main.mjs` | Biaya terukur jauh di bawah cara PowerShell; tampilan Works hanya memuat Works dan yang dijalankannya, tampilan This PC memuat semua program | Tabel proses palsu; PID dipakai ulang. Audit `securitymaxxing:diff` | S-h |
| 36.10b 🔒 *(baru 2026-12-24)* | **Stop dan "Not in use".** Stop per proses dan massal dengan audit. Rincian: [rencana-resource-manager.md](rencana-resource-manager.md) | `process_manager.py`, `terminal-pty.mjs`, `cli_engine/session_manager.py` | Hanya proses yang dimulai Works bisa berhenti, beserta anaknya | Id palsu dan PID dipakai ulang ditolak; ditolak dari remote. Audit `securitymaxxing:diff` | S-h |
| 36.10c *(baru 2026-12-24)* | **UI panel dan tombol** di kaki sidebar. Mockup: [mockup-resource-manager.html](mockup-resource-manager.html), posisi A | `components/resources/*` *(baru)*, `app-sidebar.tsx` | Sesuai mockup | Vitest; Electron terang dan gelap, 720/1280 | S-h |
| 36.10d *(baru 2026-12-24)* | **Audit resource manager** | dokumen | Temuan tinggi ditutup; `security-model.md` diperbarui | — | S-m |
| 36.11a *(baru 2026-12-24)* | **Sidebar dari data.** Satu daftar item, penyimpanan per perangkat, dan tombol More. Rincian: [rencana-sidebar-kustom.md](rencana-sidebar-kustom.md) | `components/app-sidebar.tsx`, `lib/sidebar-layout.ts` *(baru)*, `lib/app-shell.tsx` | Tanpa pengaturan, tampilan sama persis dengan sebelumnya; data rusak kembali ke bawaan | Vitest penyimpanan, urutan, More; Electron | S-h |
| 36.11b *(baru 2026-12-24)* | **Settings › Sidebar.** Pratinjau, titik awal, urutan, ukuran, logo, dan Reset. Rincian: [rencana-sidebar-kustom.md](rencana-sidebar-kustom.md) | `components/settings/sidebar-section.tsx` *(baru)*, `routes/settings.tsx` | Sesuai [mockup](mockup-sidebar-kustom.html); garis kartu mengikuti K1 | Vitest; Electron terang dan gelap, 720/1280; keyboard | S-h |
| 36.11c *(baru 2026-12-24)* | **Pilihan Teams dan Recents**, klik kanan, dan menyeret di sidebar. Rincian: [rencana-sidebar-kustom.md](rencana-sidebar-kustom.md) | `components/bots/team-list.tsx`, `components/sidebar-recents.tsx` | Sesuai mockup | Vitest; Electron | S-m |
| 36.11d *(baru 2026-12-24)* | **Audit sidebar** | dokumen | Semua halaman bisa dibuka pada setiap kombinasi; permintaan izin selalu terlihat | — | S-m |
| 36.12a 🔒 *(baru 2026-12-25)* | **Perbaikan bug salinan tugas yatim** dan folder sementara yang tidak disapu. Rincian: [rencana-storage.md](rencana-storage.md) | `store/retention.py`, `worktrees.py`, `routers/agent_runs.py` | Tugas baru tidak lagi tertolak karena salinan yatim | Repo git sementara; catatan lewat 90 hari. Audit `securitymaxxing:diff` | S-m |
| 36.12b *(baru 2026-12-25)* | **Pemindai dan status** Safe, Check, Keep; hanya membaca. Rincian: [rencana-storage.md](rencana-storage.md) | `storage_scan.py` *(baru)*, `routers/` | Yang tidak dikenal = Keep | Satu tes per aturan status | S-h |
| 36.12c 🔒 *(baru 2026-12-25)* | **Pembersih** (bagian 1: pemeriksaan ulang, Recycle Bin, audit; bagian 2: pemadatan basis data). Rincian: [rencana-storage.md](rencana-storage.md) | `storage_clean.py`, `file_removal.py` *(baru)*; bagian 2: `store/maintenance.py` | Junction ke luar folder tidak pernah ikut terhapus | Junction, berkas terkunci, status berubah. Audit `securitymaxxing:diff` | S-h |
| 36.12d *(baru 2026-12-25)* | **UI Settings › Storage** | `components/settings/storage-section.tsx` *(baru)*, `routes/settings.tsx` | Sesuai [mockup](mockup-storage.html) | Vitest; Electron terang dan gelap, 720/1280 | S-h |
| 36.12e *(baru 2026-12-25)* | **Pembersihan otomatis**, mati bawaan | `store/retention.py` | Tidak pernah menyentuh "Check first" | Test jadwal dan batas | S-m |
| 36.12f *(baru 2026-12-25)* | **Audit Storage** | dokumen | Temuan tinggi ditutup | — | S-m |
| 36.13a 🔒 *(baru 2026-12-25)* | **Uji coba driver sensor** dan penetapan ADR. **Berhenti untuk keputusan pemilik.** Rincian: [rencana-hardware-monitor.md](rencana-hardware-monitor.md) | dokumen | Akurasi, Defender, Memory Integrity, biaya, dan kipas tercatat | Dibandingkan dengan HWiNFO | S-h |
| 36.13b *(baru 2026-12-25)* | **Pembaca hardware dari Windows**: GPU, VRAM per proses, SSD, clock, daya, ruang disk. Rincian: [rencana-hardware-monitor.md](rencana-hardware-monitor.md) | `hardware_status.py` *(baru)*, `routers/resources.py` | Sensor kosong tidak menjadi 0; ditolak dari remote | Data rekaman; dicocokkan dengan Task Manager | S-h |
| 36.13c 🔒 *(baru 2026-12-25)* | **Layanan "Works Sensors"**, hanya baca. Rincian: [rencana-hardware-monitor.md](rencana-hardware-monitor.md) | proyek C# *(baru)* | Tidak menerima masukan; akses dari PC lain ditolak | Audit `securitymaxxing:diff` | S-h |
| 36.13d 🔒 *(baru 2026-12-25)* | **Pemasangan driver dan layanan**, pembaruan, perbaikan, uninstall. Rincian: [rencana-hardware-monitor.md](rencana-hardware-monitor.md) | `installer/installer.nsh`, `electron-builder.yml` | Works tetap terpasang bila izin ditolak | Pasang, tolak, perbarui, uninstall di Windows bersih. Audit `securitymaxxing:diff` | S-h |
| 36.13e *(baru 2026-12-25)* | **Halaman Device dan ringkasan panel** | `routes/device.tsx` *(baru)*, `components/resources/*` | Sesuai [mockup](mockup-hardware-monitor.html) | Vitest; Electron terang dan gelap, 720/1280 | S-h |
| 36.13f *(baru 2026-12-25)* | **Titik dan notifikasi panas** | `resource-button.tsx`, `apps/desktop/src/main.mjs`, `notifications-section.tsx` | Paling sering sekali per 30 menit per perangkat; bisa dimatikan | Vitest; Electron | S-m |
| 36.13g *(baru 2026-12-25)* | **Audit pemantauan hardware** | dokumen | Temuan tinggi ditutup; `security-model.md` diperbarui | — | S-m |
| 36.14a 🔒 *(baru 2026-12-25)* | **Uji coba widget di taskbar** dan ADR: Deskband11Lib dibanding jendela di atas taskbar. **Berhenti untuk keputusan pemilik.** Rincian: [rencana-widget-taskbar.md](rencana-widget-taskbar.md) | dokumen | Terbukti tergambar di 26H2; taskbar tidak macet saat Works macet | Explorer restart, ganti DPI, layar penuh; memori diukur | S-h |
| 36.14b 🔒 *(baru 2026-12-25)* | **Data dan aksi widget**: ringkasan, isi pertanyaan di Inbox, preload tanpa token. Rincian: [rencana-widget-taskbar.md](rencana-widget-taskbar.md) | `routers/inbox.py`, `widget-ipc.mjs` *(baru)*, `widget-preload.cjs` *(baru)* | Token tidak sampai ke widget; `desktop_only` ditolak | Id palsu, kartu kedaluwarsa, dijawab dua kali. Audit `securitymaxxing:diff` | S-h |
| 36.14c *(baru 2026-12-25)* | **Panel widget**, dibuka dari ikon di sebelah jam | `routes/widget.tsx` *(baru)*, `widget-window.mjs` *(baru)* | Sesuai [mockup](mockup-widget-taskbar.html) | Vitest; Electron terang dan gelap; keyboard | S-h |
| 36.14d *(baru 2026-12-25)* | **Strip taskbar dan mode melayang** sesuai ADR 36.14a | `widget-window.mjs`, `package.json` | Kembali ke ikon di sebelah jam bila gagal menempel | Electron; aplikasi terpasang | S-h |
| 36.14e *(baru 2026-12-25)* | **Settings › Widget** | `components/settings/widget-section.tsx` *(baru)*, `routes/settings.tsx`, `settings.mjs` | Sesuai [mockup](mockup-widget-taskbar.html); widget mati bawaan; urutan lewat seret | Vitest; Electron terang dan gelap, 720/1280 | S-h |
| 36.14f *(baru 2026-12-25)* | **Audit widget** | dokumen | Temuan tinggi ditutup; `security-model.md` diperbarui | — | S-m |
| 36.9 | **Audit fase.** | dokumen | — | — | S-l |

### Fase R Riset (dokumen saja, kapan saja)

| Irisan | Isi | Hasil |
|---|---|---|
| R.1 | Audit kelayakan 68 API Google Console/Workspace/MCP (E1) | Daftar adopsi/tolak → Cadangan atau fase baru |
| R.2 | Evaluasi supermemory untuk memori Works (E2) | Rekomendasi |
| R.3 | Spike pratinjau DOCX/XLSX asli (C2) *(2026-12-24: dilebur ke 34.19a, [rencana-office-asli-edit.md](rencana-office-asli-edit.md))* | Rekomendasi di 34.19a |
| R.4 | ADR Computer Use + daftar 7 kelompok fitur Orca "jangan diadopsi" (I5) *(2026-12-15: draf ADR ditulis dan keputusan CU-1..CU-8 diambil pemilik di [rencana-computer-use-tab-agen.md](rencana-computer-use-tab-agen.md); implementasi menjadi Fase 43, ADR final di 43.0)* | ADR, BERHENTI |

### Tambahan Bot di fase lama

37.11b engine CLI per Bot, 39.5b 🔒 `dispatch_bot` + Worktree Cleanup, 40.5b Bot di profil mesin. Rinciannya di [rencana-fase-25-34.md](rencana-fase-25-34.md).

## 6. Peta nomor

| Lama | Baru |
|---|---|
| draf 26d, 26e, 26f, 26g, 26h | 27, 28, 29, 30, 31 |
| Fase 27 (27.0–27.8) | Fase 32 (32.0–32.8) |
| Fase 28 | Fase 33 (shell) + 34 (isi tab) |
| 28.0 | 33.0 |
| 28.1, 28.2, 28.2b | 34.1, 34.2, 34.2 |
| 28.3, 28.4 | 34.3 |
| 28.5, 28.6, 28.7, 28.7b | 34.4, 34.5, 34.6, 34.7 |
| 28.7c, 28.7d, 28.7e, 28.7f, 28.7g | 34.9, 34.12, 34.10, 34.13, 34.14 |
| 28.8, 28.9 | 34.11, 34.15 |
| Fase 29–34 | Fase 37–42 (nomor irisan sama, mis. 29.11 → 37.11) |

**34.7c (halaman tab baru meniru Orca; UI saja, pecahan dari 34.7):** status dalam PR, menunggu persetujuan pemilik via screenshot. Lihat [status/fase-34-7c-new-tab-orca.md](../status/fase-34-7c-new-tab-orca.md).

**34.7d (toolbar alamat + menu ⋯ meniru Orca; UI saja, pecahan dari 34.7):** status dalam PR, menunggu persetujuan pemilik via screenshot. Lihat [status/fase-34-7d-browser-toolbar-menu.md](../status/fase-34-7d-browser-toolbar-menu.md).

Tidak diganti: dokumen di `docs/history/`, berkas status yang sudah ditutup, dan komentar kode di `services/` serta `apps/` yang menyebut nomor lama. Bacalah dengan peta ini. PR #854 (dulu 27.0, kini 32.0) dan #855 (dulu 28.0, kini 33.0) tetap di cabangnya.

## 7. Risiko dan asumsi

- PR #854 dan #855 sama-sama menambah §11 di `ARCHITECTURE.md`; yang merge belakangan harus menomori ulang bagiannya.
- `mockup-bot-works-v5.html` basi soal drawer 290 px (KP-8).
- Bot dengan `dispatch_bot` memperbanyak sesi latar yang menjalankan tool tulis; pagarnya kebijakan Bot, kartu izin, `nestedWorkerMaxDepth=1`, batas serentak sesi worktree Fase 39.
- STT mengirim audio ke Google (Gemini); tidak disimpan oleh Works. Pemilik melihat keterangan ini di Voice & Input.
- Updater (31.3) menjalankan program pihak ketiga atas klik pemilik, seperti KL-1.
- Asumsi planner, bukan keputusan pemilik: urutan irisan dalam 30 dan 36 boleh ditukar bila berkasnya terpisah.
