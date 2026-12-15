# Audit menyeluruh Works vs Orca (2026-12-15)

Status: **keputusan pemilik 2026-12-15** (bagian D, F, G). Dokumen ini bahan desain; irisan implementasi ditulis di [rencana-fase-31b-31d.md](rencana-fase-31b-31d.md) dan tempelan ke Fase 32–39. Audit sebelumnya tetap berlaku untuk cakupannya: [audit-orca.md](audit-orca.md), [audit-orca-lanjutan.md](audit-orca-lanjutan.md), [audit-orca-bots-2026-11-24.md](audit-orca-bots-2026-11-24.md), [audit-orca-orkestrasi-2026-12-09.md](audit-orca-orkestrasi-2026-12-09.md). Bila berbeda, dokumen ini yang berlaku untuk T-1 (Full access, bagian F).

## Latar

Pemilik ingin memakai Orca sebagai acuan utama, baik untuk memperluas fitur Works maupun memperbaiki yang sudah ada. Audit-audit sebelumnya hanya mencakup sebagian:

| Audit | Cakupan |
|---|---|
| `audit-orca.md`, `audit-orca-lanjutan.md` (10-25) | Fitur umum |
| `audit-orca-bots` (11-24) | Bot |
| Obsidian `08 - Audit Halaman & Pengaturan Orca vs Works` (12-08) | 39 Settings + 7 halaman |
| `audit-orca-orkestrasi-2026-12-09.md` | Orkestrasi, ACP, mode chat dan terminal |

Bagian yang **belum pernah diaudit**:
- ketahanan model dan provider (fallback, limit, akun),
- cara system prompt dirakit,
- fitur Chat UI tingkat pesan,
- usage, notifikasi, pemulihan,
- otomasi Bot (look-around, merapikan memori).

Audit ini mengisi celah itu dan merangkum semuanya ke kategori **Layak / Optional / Tidak**.

**Sumber:**
- Works `origin/main` `19e5eece`: kode `services/agent` (220 modul), `apps/ui`, `docs/PLAN.md`, dan rencana fase.
- Orca `stablyai/orca` HEAD `38a497a9` (2026-12-15, 47.275 berkas, MIT), dibaca lewat `gh api` tanpa clone.
- 75 halaman dokumentasi resmi `docs/site/content/docs`.
- Pengamatan langsung dari sesi bot ini yang berjalan di Orca 1.4.304.

---

## A. Temuan inti (bukti)

### A1. Fallback model/API: Works lemah di sini, dugaan pemilik benar

**Keadaan Works sekarang**
- `gemini_client._stream_with_recovery` mencoba **satu** model cadangan saja (`state.fallback_model`, `fallback_used` sekali).
  - Ada retry sabar 60 dtk yang diatur lewat env (`AI_GEMINI_PATIENT_*`).
  - Pindah ke cadangan setelah 2 kali gagal berturut-turut.
- Rantai cadangan di-hardcode untuk Gemini di `model_registry.py`:
  - `FALLBACK_CHAIN`, `LEGACY_FALLBACK {3.1↔3.5}`;
  - `decide()` berbasis benchmark Gemini.
  - `role_routes` hanya terlihat di Diagnostics. Settings > Models punya editor Roles berurutan, tetapi runtime hanya memakai dua model pertama (lihat C1).
- `key_pool.py` sudah baik: round-robin, cooldown 429, kunci nonaktif saat 401/402, maks 50 kunci. Tapi cooldown hanya disimpan di memori.
- Tidak ada pemberitahuan di chat bahwa model sudah dipindah. Tidak ada auto-continue saat kuota pulih. Tidak ada cek "belum login" sebelum kirim.

**Cara Orca menanganinya**
- Orca tidak berpindah model. Orca **berpindah akun**: "Switch accounts automatically", menunggu giliran selesai lalu restart di akun berikutnya (`rate-limits/`, `claude-accounts/`, `codex-accounts/`).
- **Auto-continue setelah limit reset**: default aktif, batas 24 jam, ada tombol "Don't continue" (`native-chat-usage-limit-auto-continue-setting.ts`).
- **Usage roster** di status bar: per penyedia, jendela 5 jam, harian, mingguan; peringatan saat 80%; "Use reset" (`agents/usage-tracking.mdx`).
- `codex-unavailable-model-retry.ts`: model ditolak → ulangi sekali di model default akun itu.
- Cek "signed out" sebelum Send, tanpa menonaktifkan tombol Send.

**Kesimpulan:** Works lebih unggul di pool kunci API dan budget. Orca lebih unggul di pengalaman pengguna saat kena limit (beralih otomatis, lanjut sendiri, terlihat jelas).

### A2. System prompt

**Keadaan Works sekarang**
- `prompt_builder.py` 2.047 baris. `BASE_SYSTEM_PROMPT` bergaya asisten jawaban: "Assume the user is a beginner… complete, layered answer" (panjang secara bawaan).
- `prompt_modules` sudah memotong katalog artifact sekitar 37,7 rb karakter secara dinamis. Ini bagus.
- Zona waktu di-hardcode `WIB = timezone(+7)`.
- Riwayat dibatasi `DEFAULT_HISTORY_TOKEN_BUDGET = 6000` (maks 30.000) lewat `context_manager.py`. Sangat kecil untuk model dengan konteks 1 juta.
- `/compact` hanya manual (`KEEP_LAST 4`). Pemangkasan hasil tool sudah otomatis.
- Instruksi proyek `AGENTS.md`: maks 4.000 karakter, maks 3 folder. Sudah ada pemindaian injeksi.

**Cara Orca menanganinya** (`bot-preamble.ts`, `bot-session-instructions.ts`, `claude-bot-session-options.ts`)
- **Berlapis dan ditambahkan** ke prompt agen, bukan mengganti: identitas (nama), `SOUL.md` yang diedit pemilik, `MEMORY.md` yang **dikutip sebagai catatan, bukan instruksi** (dengan batas baris), "Tools" (tabel *tool mana untuk tugas apa*), "Rules".
- Blok dicatat per sesi (`instructionsKey`). Blok hanya dikirim saat prompt dibangun ulang; fork dan resume tidak menghitungnya sebagai sudah dikirim.
- Penyampaian per agen: Claude `append` ke preset, Codex `developerInstructions`, ACP lewat berkas atau config.

**Kesimpulan:** prompt Works kuat untuk mutu jawaban. Yang kurang: lapisan persona/memori yang bisa diedit, tabel perutean tool, zona waktu yang benar, dan anggaran konteks yang mengikuti model.

### A3. Chat UI: Works sudah punya banyak, ada beberapa celah

**Yang sudah ada di Works:** steer + antrean (`chat-dock`, `steer_inbox.py`), edit pesan, reply, Find (`chat-message-viewport`), STT `MediaRecorder`, command palette, fork (`chat-fork-origin`), ContextCard (31.2b), todo progress, subagent card, rollback berkas (`rollback.py`), side chat.

**Yang belum ada** (dari `agents/native-chat.mdx`):
- Rewind ke pesan + pulihkan berkas;
- Fork dari respons mana pun;
- Message rail penanda prompt;
- Auto-continue setelah limit;
- Menyelesaikan "pengiriman belum pasti" setelah crash, tanpa duplikat;
- Kartu antrean yang bisa diatur ulang urutannya dan "Send all";
- Jawab pilihan bernomor dengan tombol angka;
- Strip tugas latar dengan Stop per tugas;
- Ringkasan berkas berubah per giliran;
- **MCP Apps** (UI interaktif dari tool MCP);
- Anotasi gambar dengan pin;
- Penamaan chat oleh agen.

### A4. Bot (Fase 35 direncanakan; dibandingkan dengan cara Orca bekerja)

Belum ada di PLAN:
- **Look-around** (saran terjadwal, hanya baca);
- **Merapikan memori tiap malam** (tanpa tool);
- **Item / Needs you**: papan kerja dengan pertanyaan dan tombol pilihan;
- **Who can ask**;
- Impor bot;
- Template bot (bug-reproduction, ci-failure-triage, dll.).

Semua ini terbukti berguna di sesi bot ini sendiri.

### A5. Lain-lain dari Orca

- Usage/Stats: perkiraan biaya dari tabel harga lokal.
- Notifikasi: lonceng persisten, tandai belum dibaca, bisu per workspace, suara kustom, **deteksi pengguna sedang tidak di depan PC** (`desktop-away-state.ts`), sehingga notifikasi dialihkan ke HP.
- Pemulihan: daemon menjaga agen tetap hidup saat app ditutup, watchdog untuk app yang hang, `native-chat-recovery`.
- Riwayat sesi lintas agen CLI (`ai-vault`): pindai transkrip Claude/Codex di disk, lalu resume.
- Dikte: STT lokal `transcribe-cpp` + VAD, lalu **pembersihan teks dikte oleh agen**.
- Viewer: Jupyter, CSV/TSV, PDF, audio/video, Mermaid.
- Rujukan rahasia `op://` (1Password) / AWS Secrets.
- Checkpoint worktree; hibernasi workspace; link preview; "Add to chat" dari editor/terminal/preview; `@` mention berkas.

---

## B. Fitur Orca yang menarik ditambahkan ke Works

### Layak

| # | Fitur | Bentuk di Works | Asal Orca |
|---|---|---|---|
| B1 | **Auto-continue setelah kuota/limit pulih** | Giliran yang gagal karena `quota` dijadwalkan ulang lewat `scheduler` saat `Retry-After`/reset tiba; bawaan aktif, batas 24 jam, tombol "Jangan lanjutkan" | auto-continue |
| B2 | **Usage roster + peringatan 80%** | Chip di status bar: pemakaian per provider/kunci (dari `usage_today`, `key_pool`, header rate-limit), waktu reset, peringatan 80% | usage-tracking |
| B3 | **Rewind ke pesan + pulihkan berkas** | Memakai `rollback.py` yang sudah ada + batas pesan | Rewind to here |
| B4 | **Item / Needs you** untuk Bot dan tugas panjang | Papan kerja: status, pertanyaan + tombol pilihan, tautan PR; masuk Fase 35 | bot items |
| B5 | **Look-around + merapikan memori** *(dikoreksi)* | Works **sudah punya** "Proactive checks" (`proactive.py`, hanya satu baris notifikasi) dan "Memory upkeep" mingguan (`memory-upkeep-card`). Yang ditambahkan dari Orca: daftar saran yang bisa ditindaklanjuti (bukan hanya notifikasi), per Bot, riwayat + **Undo** perubahan memori, dan mati otomatis setelah gagal berturut-turut | look-around, memory tidy-up |
| B6 | **MCP Apps** | Render UI interaktif dari tool MCP di kartu chat (sandbox iframe seperti `chat-artifact-webapp`) | MCP App |
| B7 | **Notifikasi sadar-ketidakhadiran** | Bila desktop tidak aktif, kirim lewat Web Push/Telegram; bila aktif, cukup di desktop | desktop-away-state |
| B8 | **Penyelesaian "pengiriman belum pasti"** | Setelah crash: cek transkrip; tandai Sending / Not sent / tidak pasti; Retry tanpa duplikat | native-chat-recovery |
| B9 | **Pembersihan teks dikte** | Hasil STT dirapikan model murah sebelum masuk composer (opsional per kirim) | dictation-cleanup |
| B10 | **Riwayat sesi agen CLI** (setelah Fase 37) | Panel daftar transkrip Claude Code/Codex di disk + "Resume di chat Works" | ai-vault, session-history |

### Optional

| # | Fitur | Catatan |
|---|---|---|
| O1 | Message rail penanda prompt | Murah, membantu percakapan panjang |
| O2 | Kartu antrean bisa diatur ulang + Send all | Melengkapi `chat-dock` |
| O3 | Pilihan bernomor dijawab dengan tombol angka | Untuk `ask_user_question` |
| O4 | Strip tugas latar + Stop per tugas | Setelah Fase 39 |
| O5 | Viewer Jupyter, CSV, audio/video | Melengkapi file-preview |
| O6 | Anotasi gambar dengan pin sebelum kirim | Mirip 34.9 Draw |
| O7 | Rujukan rahasia `op://` 1Password | Pemilik memakai vault sendiri; hanya bila dipakai |
| O8 | Watchdog hang + laporan hang lokal (tanpa telemetri) | Diagnostics |
| O9 | Template Bot (bug-repro, CI triage, standup) | Setelah Fase 35 |
| O10 | Link preview di chat | Kosmetik |
| O11 | "Add to chat" dari editor, terminal, dan preview | Setelah Fase 34 |
| O12 | Multi-akun langganan CLI + ganti akun otomatis saat limit (tunggu giliran selesai) | Claude Code/Codex, Fase 37 *(dipilih pemilik 2026-12-15)* |
| O13 | Hibernasi sesi agen/terminal menganggur | *(dipilih pemilik 2026-12-15; dipindah dari "Tidak")* |

### Tidak (sudah ada pagar I5 + alasan baru)

Pagar I5 tetap berlaku: Account/cloud/shared-links, SSH/orcad/VM, emulator, halaman pairing HP, team sharing, halaman Git/PR penuh, telemetry/star-nag/pet/feature wall.

Tambahan baru yang juga ditolak:
- **Managed configuration** (kebijakan enterprise): Works hanya dipakai satu orang.
- **Daemon PTY yang tetap hidup setelah quit**: mengubah lifecycle aplikasi; tray 31.5 sudah cukup.
- **Integrasi Jira/GitLab/Bitbucket/Azure**: lewat MCP saja, sesuai keputusan 08.
- **Avatar generation, warp-themes, ghostty/kitty import**: kosmetik.

---

## C. Fitur Works yang perlu diperbaiki dengan acuan Orca

### Layak

| # | Area Works | Masalah (bukti) | Perbaikan, mengacu ke Orca |
|---|---|---|---|
| C1 | **Fallback model** | *(dikoreksi setelah audit Settings)* Settings > Models sudah punya editor Roles dengan urutan N model (`RoleEditor` + `ReorderList`), tetapi runtime hanya memakai `models[0]` dan `models[1]` (`provider_router._override`); model ke-3 dan seterusnya diabaikan; `/model` per percakapan menghapus cadangan; jalur legacy tetap hardcode Gemini (`model_registry.FALLBACK_CHAIN`); peralihan tidak terlihat; cooldown hanya di memori | Rantai cadangan **N model lintas provider** yang bisa diedit di Settings > Models (per peran); *circuit breaker* per model yang disimpan di DB (pola cooldown `key_pool` + circuit breaker orkestrasi Orca); chip "Beralih ke <model> karena <alasan>" di giliran itu; model ditolak/tidak ada → ulangi sekali di model default (pola `codex-unavailable-model-retry`); hapus hardcode 3.1/3.5 dari jalur non-legacy |
| C2 | **Anggaran konteks** | Riwayat 6.000 token (`context_manager`); `/compact` hanya manual | Anggaran = persentase jendela konteks model (`model_capabilities`); kompaksi otomatis di ambang (misalnya 80%) memakai `compact_conversation` yang sudah ada; indikator di ContextCard |
| C3 | **Lapisan system prompt** | Persona dan memori tidak berlapis/tidak bisa diedit; zona waktu WIB hardcode | Lapisan model Orca: *identitas + persona (berkas yang bisa diedit pemilik, per Bot di Fase 35) + memori dikutip sebagai catatan dengan batas + tabel "tool mana untuk tugas apa" yang dibangun dari `tool_registry` + aturan*; zona waktu dari OS/setelan; blok yang dikirim dicatat per sesi (pola `instructionsKey`; Works sudah punya `compute_prompt_target_hash`) |
| C4 | **Gaya jawaban bawaan** | "Assume beginner… complete layered answer" membuat jawaban panjang secara bawaan | Jadikan profil yang bisa dipilih (`response_profile.py` sudah ada): Ringkas / Seimbang / Lengkap; bawaan Seimbang |
| C5 | **Cek kesiapan sebelum kirim** | Kunci kosong/nonaktif baru ketahuan setelah gagal | Banner di composer "Kunci <provider> habis/nonaktif" tanpa menonaktifkan Send (pola Orca "signed out") |
| C6 | **Ketahanan cooldown** | Cooldown `key_pool` hilang saat restart | Simpan cooldown dan `Retry-After` ke `provider_key_state` |
| C7 | **Notifikasi** | Belum ada mark unread, bisu per percakapan, lonceng persisten | Tambahkan ke `notifications-section` + inbox |

### Optional

| # | Area | Catatan |
|---|---|---|
| CO1 | Penamaan chat | Pilih model penamaan di Settings (Orca: "naming agent") |
| CO2 | Instruksi proyek | Batas 4.000 karakter / 3 folder dinaikkan atau diatur per folder |
| CO3 | Estimasi biaya | Tabel harga lokal yang bisa diperbarui + penanda "harga diperkirakan" (Works sudah punya `cost_usd`) |
| CO4 | Riwayat percakapan | Pengelompokan per folder kerja/agen seperti Session History |

### Tidak (Works lebih bagus)

| Area | Alasan |
|---|---|
| Pool kunci API (50 kunci, round-robin/prioritas, 401/402 nonaktif) | Orca tidak punya; Orca memakai akun langganan |
| Budget/guard biaya (`budget_guard`) | Orca hanya menampilkan, tidak membatasi |
| Memori (FTS5 + vektor, ekstraksi otomatis, kurasi) | Memori bot Orca berupa berkas Markdown; Works jauh lebih kaya |
| Keamanan prompt (pemindaian injeksi instruksi proyek, penjaga Aturan Prompt 31, `untrusted`) | Lebih ketat dari Orca |
| Izin (kartu, mode Manual/Plan/Auto, smart approval) | Kartu dan smart approval Works lebih rinci; mode Full access tetap ditambahkan (bagian F) |
| Katalog skill/plugin (verifikasi sha, OSV) | Lebih aman dari katalog git Orca |
| Kanal (Telegram, WhatsApp, Email, Web Push) | Orca tidak punya WhatsApp/Email untuk agen pribadi |
| Rollback berkas per tool | Rewind Orca butuh snapshot workspace; Works sudah granular |

---

## D. Keputusan pemilik dan penempatan (2026-12-15)

Keputusan:
- **Semua** butir Layak (B1–B10, C1–C7) dan **semua** Optional (O1–O13, CO1–CO4) diambil. Tidak ada yang didahulukan; tiap butir ditempel ke fase dan sub-fase yang sudah ada menurut topik dan urutan berkasnya, supaya satu berkas tidak disentuh dua kali.
- **Fondasi backend** *(posisi direvisi 2026-12-15: Fase 31–32 sudah selesai, jadi paralel dengan Fase 33/34 (keputusan pemilik 2026-12-15); 31d setelah PR 34.1 merge; rilis 1.13.x setelah 1.13.0)*: fase baru **31b** dan **31c**, sesuai pola nama 25b/26b. Bagian UI-nya menempel ke fase UI yang sudah ada (33, 36, 38).
- **Gaya jawaban**: profil Ringkas / Seimbang / Lengkap, bawaan **Seimbang**.

| Fase | Butir yang ditempel | Alasan penempatan |
|---|---|---|
| **31b Ketahanan model** *(baru, sebelum 32)* | C1 backend (rantai N model lintas provider per peran, circuit breaker persisten, event "beralih model", ulang sekali di model default), C6, C5 backend (endpoint kesiapan), B1 (auto-continue lewat `scheduler`), B2 backend (header rate-limit, waktu reset) | Fondasi yang dipakai semua mesin; berkasnya `gemini_client.py`, `provider_router.py`, `key_pool.py`, `model_registry.py` |
| **31c Konteks & prompt** *(baru, setelah 31b)* | C2 (anggaran % jendela + kompaksi otomatis), C3 (lapisan prompt global: identitas, persona, memori dikutip, tabel tool, aturan, zona waktu OS), C4 backend (profil gaya, bawaan Seimbang), CO1 backend (model penamaan), CO2 (instruksi proyek) | `prompt_builder.py`, `context_manager.py`, `compaction.py`, `response_profile.py` berurutan |
| 32 Remote | B7 (notifikasi sadar-ketidakhadiran), C7 (mark unread, bisu per percakapan, lonceng) | Satu jalur dengan Web Push dan health checks |
| 34 Isi tab | O5 (viewer Jupyter/CSV/audio-video), O6 (anotasi gambar, satu komponen dengan 34.9 Draw), O11 (Add to chat dari editor/terminal/preview) | Memakai tab dan pratinjau 34.x |
| 35 Bot | B4 (Item / Needs you), B5 (look-around + merapikan memori), O9 (template Bot), C3 per Bot (persona per Bot) | Bot inti |
| 36 Settings pendukung | UI C1 (editor rantai cadangan), UI B2 (roster pemakaian di Stats), UI C4 dan CO1, CO3 (tabel harga lokal), O7 (`op://`), O8 (watchdog hang di Diagnostics) | Pane Settings yang sudah direncanakan |
| 37 Mesin CLI | O12 (multi-akun + ganti akun otomatis), B6 (MCP Apps), B8 (status kirim setelah crash), B10 (riwayat sesi CLI, setelah 37.11) | Menempel ke adapter CLI dan kartu tool |
| 38 Composer | B3 (rewind + pulihkan berkas), O1 (message rail), O2 (antrean diatur ulang + Send all), O3 (tombol angka), O10 (link preview), B9 (rapikan dikte), UI C5 (banner kesiapan) + chip "beralih model", UI B1 (pemberitahuan "Jangan lanjutkan"), CO4 (pengelompokan riwayat) | Semua di composer dan transkrip chat |
| 39 Orkestrasi | O4 (strip tugas latar + Stop per tugas), O13 (hibernasi sesi menganggur) | Memakai store orkestrasi 39.1a |
| **31d Mode Full access** *(baru, setelah 31c; lihat bagian F)* | Mode izin keempat di atas Auto | `approval_policy.py`, `auto_mode.py`, `work_mode.py`, `smart_approval.py` berurutan |
| 37 Mesin CLI (tambahan F) | Full access diteruskan ke agen CLI sebagai flag lewati izin | Revisi 37.3, 37.6b, katalog 37.6c |

Daftar fitur Orca yang ditolak (pagar I5 + tambahan di bagian B) **tetap ditolak** (keputusan pemilik 2026-12-15). Satu-satunya pengecualian adalah Full access.

Dampak *(diputuskan 2026-12-15)*: 1.13.0 (32.8) tidak menunggu 31b–31d; ketiganya dirilis sebagai 1.13.x.

---

## F. Mode Full access (keputusan pemilik 2026-12-15)

**Keputusan**
- Mode izin keempat: Manual → Plan → Auto → **Full access**.
- Selama mode aktif, **tidak ada kartu izin sama sekali** (setara Full access/YOLO di Orca).
- Berlaku di:
  - desktop, per percakapan;
  - jadwal dan otomasi;
  - kanal remote (Telegram, WhatsApp, Web Remote);
  - agen CLI eksternal: Claude Code `--dangerously-skip-permissions`, Antigravity full access, setara untuk Codex/ACP sesuai katalog 37.6c.
- **Keputusan lama yang dicabut atau direvisi:**
  - K-24 dan T-1 ("tanpa bypass izin") dicabut, khusus untuk mode Full access.
  - Daftar ditolak di `audit-orca-orkestrasi-2026-12-09.md` §7 direvisi: T-1 keluar dari daftar.
  - Test negatif "flag lewati izin tidak pernah dirakit" di 37.3, 37.6b, 34.5c diganti menjadi "flag hanya dirakit bila Full access aktif".
- T-2 (coordinator menyetujui izin worker), T-3 (trust folder otomatis), dan T-6 (hook memutuskan izin) **tetap ditolak**.

**Yang tetap berlaku karena bukan kartu**

Ini default desain dan dicatat di ADR 31d.0:
- batas folder `readwrite` dan berkas terproteksi;
- rahasia tidak pernah masuk ke model;
- keluaran ditandai `untrusted`;
- `audit_log` tiap aksi;
- batas aksi browser;
- Hard Stop Computer Use.

**Pengaman tanpa kartu yang diusulkan** (dibahas di ADR, bukan kartu per aksi):
- lencana "Full access" yang selalu terlihat di chat dan di pesan kanal;
- menyalakan Full access hanya dari desktop, langsung dari menu mode **tanpa dialog konfirmasi** (revisi pemilik 2026-12-15), walau boleh dipakai di percakapan remote;
- jadwal mencatat mode saat dibuat.

**Risiko yang harus diketahui pemilik**

Di kanal remote dan jadwal, isi pesan masuk (misalnya grup WhatsApp, email, halaman web) bisa berisi prompt injection. Dengan Full access, agen akan menjalankan perintah itu tanpa ditanya, termasuk menghapus berkas di folder yang diizinkan atau mengirim pesan. Di agen CLI dengan flag lewati izin, Works tidak punya kendali lagi atas tool bawaan agen itu.

**Irisan**
- **31d**: `31d.0 ⏸` ADR + mockup pemilih mode → `31d.1 🔒` backend (`approval_policy` mode `full_access`, `work_mode`, jadwal, kanal) → `31d.2` UI pemilih mode + lencana → `31d.9` audit `securitymaxxing:diff`.
- **Bagian CLI**: revisi 37.3/37.6b/37.6c (flag per agen di katalog; KO-18 tetap berlaku untuk mode lain).

---

## G. Audit Settings Orca, layer demi layer

Sumber Orca: `src/renderer/src/components/settings/navigation/settings-navigation-*-sections.ts` (±40 pane dalam 8 grup), `docs/site/content/docs/settings.mdx`, teks UI `src/renderer/src/i18n/locales/en.json`. Sumber Works: 17 pane di `apps/ui/src/routes/settings.tsx` + 41 komponen `components/settings/`.

Keterangan kolom Works: **Ada** = sudah ada; **Sebagian** = ada tapi kurang; **Rencana N** = sudah di PLAN fase N; **—** = belum ada.

### G1. Grup Interface

| Pane Orca | Pengaturan Orca (pilihan) | Works | Kategori → Fase |
|---|---|---|---|
| General | Confirmations: tanya sebelum hapus chat/otomasi/artifact, tutup chat yang berjalan | — | **Layak** S1 → 36 |
| General | Updates: Off/Check/Install, **Update delay** 1–30 hari, channel Stable | Sebagian (Desktop > Updates) | Optional S2 → 36 |
| General | Editor: word wrap, minimap, diff side-by-side/inline, auto save, Markdown view default | — (berkas hanya pratinjau) | Optional → 34 (bila editor) |
| Appearance | Theme, UI zoom, font, **Language** (12 bahasa) | Ada kecuali bahasa | Optional S3, **diambil** (Indonesia + English) → 36; membatalkan penghapusan kamus id/en di D10 |
| Appearance | **Usage percentages** % used/% remaining, status bar per provider | — | Layak (B2) → 36 |
| Appearance | Window material (Acrylic), Reduce visual effects, Contrast target | Sebagian (Motion) | Optional S4 → 36 |
| Chat | **Behavior**: antre follow-up, scroll saat kirim, **stop agen menganggur setelah**, **lanjutkan chat setelah restart**, **auto-continue setelah limit** | Sebagian (antrean) | **Layak** S5 → 31b (backend) + 38 (UI) |
| Chat | Appearance chat: font, ukuran teks/kode, line height, lebar, kontras, Match terminal | Ada (Appearance: transcript) | Tidak (sudah ada) |
| Chat | **Inline visuals** on/off | Ada (artifact selalu aktif) | Optional S6 (toggle) → 38 |
| Chat | **Chat naming**: model/agen penamaan | — | Layak (CO1) → 31c + 36 |
| Chat | Permissions for new chats, per agen | Ada (mode per percakapan) + F | Layak (F) → 31d |
| Input | Middle-click paste | — | Tidak |
| Notifications | Suara + **suara kustom per kategori**, volume, **Suppress while focused**, badge unread, **Machines**, notifikasi sistem: disk hampir penuh, riwayat chat besar | Sebagian (quiet hours, kanal, test) | **Layak** S7 (suara, suppress while focused, badge, disk penuh) → 32 |
| Stats & usage | Statistik token/model/sesi per agen (baca log lokal) | **Ada, lebih kaya** (Usage & budget) | Tidak (Works lebih bagus); log CLI → 37 |
| Shortcuts | Remap semua, filter konflik/unassigned, kebijakan Terminal-first/Orca-first | Rencana 36 | Layak, sudah direncanakan; tambahkan **Terminal-first/Works-first** S8 → 36 |
| Floating workspace | Ruang kerja melayang tanpa repo | — | Optional (backlog 08) |

### G2. Grup Capabilities (AI)

| Pane Orca | Pengaturan Orca (pilihan) | Works | Kategori → Fase |
|---|---|---|---|
| Agents | Installed agents on/off, **Default agent**, Chat/CLI per agen, Command/Arguments/Env per agen | Rencana 37.11c | Layak, sudah direncanakan |
| Agents | **Agent permissions** Manual/Auto/Yolo + "Other agents" | Ada (Manual/Plan/Auto) | Layak (F Full access) → 31d, 37 |
| Agents | Check for agent CLI updates | Ada (31.3 Dependencies) | Tidak (sudah ada) |
| Agents | Folder trust otomatis | — | Tidak (T-3 tetap ditolak) |
| Agents | **Agent status hooks** on/off | Rencana 34.5b | Layak, sudah direncanakan |
| Agents | **Keep computer awake** On / Saat agen bekerja / Off | Sebagian (`keep-awake.mjs`) | Layak S8: mode "saat agen bekerja" + chip status → 36 |
| Agents | **Prompt cache timer** (hitung mundur cache prompt) | — (cache hits ada di Usage) | Optional S9 → 38 (chip di composer) |
| Agents | Skill freshness (Update available / Needs attention) | Sebagian (katalog 19, Prompt rules 31.3c) | Optional S10 → 36 |
| MCP servers | **Satu daftar per host; pilih agen dan folder yang mendapatkannya**, sign-in sekali, "Share one process across agents", **Move/Copy to Orca** dari config agen, per-repo on/off + `.mcp.json` repo | Sebagian (Access: server, OAuth, env, Trust) | **Layak S11**: per-agen/per-folder on/off + impor dari config agen → 37.5; `.mcp.json` per folder → 36 |
| Computer use | Status izin, skill, reset akses | Rencana 43 | Layak, sudah direncanakan |
| Voice | **Microphone** pilih perangkat, **Test**, **Stop after silence**, mode Toggle/Hold/Auto, bahasa, **model lokal** (Parakeet/Whisper/SenseVoice), OpenAI-compatible, **Vocabulary**, **Remove filler words**, **AI cleanup**, Keep model loaded, GPU | Sebagian (Chat: Voice language, Auto-send) | **Layak S12**: mikrofon, Test, Stop after silence, mode Hold/Toggle, Vocabulary, filler, cleanup (B9) → 38; STT lokal tetap di luar (keputusan PLAN) → Tidak |

### G3. Grup AI Provider Accounts

| Pengaturan Orca | Works | Kategori → Fase |
|---|---|---|
| Akun Claude/Codex terpisah (Add Account, folder config sendiri), aktif, Remove | Rencana 37.9 (token) | Layak (O12) → 37 |
| **Switch accounts automatically** saat limit | — | Layak (O12) → 37 |
| Usage per akun (5 jam/mingguan/kredit), Refresh, **Use reset** | — | Layak (B2) → 31b + 36 |
| Kunci API usage provider lain (DeepSeek balance, MiniMax, GLM, Copilot credits, Cursor plan) | Sebagian (Keys; tanpa saldo) | Optional S13: tampilkan saldo/kredit bila provider punya API → 36 |
| Gemini CLI credentials (eksperimental) | — | Optional → 37 (Antigravity/Gemini CLI) |

### G4. Grup Workflows

| Pane Orca | Pengaturan Orca (pilihan) | Works | Kategori → Fase |
|---|---|---|---|
| Artifacts | Akun + link publik artifact | — | Tidak (pagar I5: shared-links) |
| Automations | Tombol Automations, cara kerja | Ada (Automations + webhooks + jeda) | Tidak (Works lebih bagus) |
| Browser | Profiles, **Password manager** (impor, Touch ID), site permissions, extensions | Sebagian (Browser & vault) | Rencana 34.7 / ADR 33.0 |
| Browser | **Default zoom, Default search engine, Default home page, Link routing**, Memory Saver | — | Layak S14 → 34.7 |
| Git | GitHub API budget, branch prefix, PR updates | — | Tidak (pagar I5: halaman Git penuh) |
| Quick commands | Perintah + preset prompt agen, global/proyek | Rencana 36 | Layak, sudah direncanakan; tambah "preset prompt agen" |
| Terminal | Shell default, font, kursor, scrollback, padding, OSC 52, batas terminal berjalan, **tanya sebelum menutup terminal berjalan**, simpan riwayat shell per workspace | Rencana 36 | Layak, sudah direncanakan; impor Ghostty/Warp/Kitty → Tidak |
| Tasks | Sumber tugas Jira/Linear/GitLab/GitHub | — | Tidak (lewat MCP) |
| Share skills | Link skill publik | — | Tidak (pagar I5) |
| Mobile emulator | Emulator Android/iOS | — | Tidak (pagar I5) |

### G5. Grup Remote, Security, Setup

| Pane Orca | Pengaturan Orca (pilihan) | Works | Kategori → Fase |
|---|---|---|---|
| Servers / SSH / WSL hosts | Remote Orca server, SSH host, WSL host | — | Tidak (pagar I5) |
| Mobile | Pairing QR, perangkat terpasang, revoke | Ada (Remote: QR, Paired devices, View only) | Tidak (Works sudah punya lewat Tailscale + PWA) |
| Privacy & telemetry | Telemetri anonim, **Diagnostics: buat berkas diagnostik, tinjau, kirim/hapus** | Ada (tanpa telemetri) | **Layak S15**: tombol "Buat berkas diagnostik" (log tersamarkan + versi + health check) untuk ditinjau pemilik, tanpa kirim otomatis → 36 |
| Developer permissions | Izin macOS (mic, kamera, aksesibilitas, layar) | — | Tidak (khusus macOS); padanan Windows: status izin mikrofon/kamera → Optional S16 → 36 |
| Integrations | GitHub (`gh`), Linear, Jira, Bitbucket, Gitea, Azure | Sebagian (Google, GitHub status) | Tidak (lewat MCP, keputusan 08) |
| Orca account / Linked accounts | Akun cloud | — | Tidak (pagar I5) |
| Workspace cleanup | Bersihkan workspace/worktree tak aktif, aturan "stale after" | — | Layak, sudah dipilih (Obsidian I2) → 39 |
| Setup guide / Onboarding checklist | Checklist langkah setup dengan progres "N dari M" di sidebar Settings | Sebagian (`setup-banner`) | Rencana 36 (I4) |

### G6. Grup Bots (Settings per Bot)

| Pengaturan Orca | Works (Fase 35 direncanakan) | Kategori → Fase |
|---|---|---|
| **Soul** (persona) yang bisa diedit, **Memory** (lihat, tambah, lupakan, riwayat per sumber, "Use theirs / Keep mine" saat bentrok) | — | Layak S17 → 35 (+ C3) |
| **Look around**: on/off, seberapa sering, hari kerja saja, "Look for…", terakhir dijalankan | Sebagian (Proactive checks global) | Layak (B5) → 35 |
| **Memory upkeep**: Tidy now, Undo, riwayat, mati otomatis setelah 10 gagal | Sebagian (Memory upkeep mingguan global, tanpa Undo) | Layak (B5) → 35; Undo juga untuk upkeep global → 36 |
| **Who can ask** (hanya saya / daftar orang) | — | Layak S18 → 35 (untuk kanal Telegram/WhatsApp/Email: siapa yang boleh menyuruh Bot) |
| Notifikasi per Bot: bisukan, perlu izin, tugas selesai, gagal | — | Layak S19 → 35 |
| Tools per Bot (tambah server MCP khusus Bot) | Rencana 35 (`bot_policy`) | Layak, sudah direncanakan |
| Agent default per Bot + Permissions | Rencana 37.11b / 40.5b | Layak, sudah direncanakan |
| **Mark items stale after**, antre follow-up saat Bot bekerja | — | Layak (B4) → 35 |
| Connectors (Slack/GitHub/Linear) per Bot | — | Tidak (lewat MCP/kanal Works) |

### G7. Grup Advanced, Experimental, About

| Pengaturan Orca | Works | Kategori → Fase |
|---|---|---|
| **Network**: HTTP proxy + bypass rules, HTTP/1.1 compatibility, mirror Node.js | — | Optional S20 → 36 (berguna bila jaringan kantor/kampus memakai proxy) |
| **Use your shell environment** + daftar variabel yang diteruskan ke agen | — | Layak S21 → 37 (agen CLI butuh PATH/variabel pemilik; daftar putih variabel) |
| Agent sleep (hibernasi), sleep after N | — | Layak (O13) → 39 |
| Activity Center / Agent Dashboard (kanban Needs you / Working / Done) | Rencana 39.7b (panel run/task/worker) | Layak, sudah direncanakan; tambah kolom Needs you (B4) |
| Release channel Stable/Hourly, Update delay | Sebagian | Optional (S2) → 36 |
| **Uninstall**: daftar yang dipasang app (hook, proses latar, akun, data) + pembersih | — | Layak S22 → 36 (Works memasang hook 34.5b, sidecar WhatsApp, profil browser, data; pemilik perlu tahu dan bisa membersihkan) |
| Pet, Star Orca, Bun AOT runtime, Window icon | — | Tidak |

### G8. Ringkasan butir baru dari audit Settings (S1–S22)

| # | Butir | Kategori | Fase |
|---|---|---|---|
| S1 | Pane "Confirmations": tanya sebelum hapus chat/otomasi/artifact, sebelum menutup chat atau terminal yang berjalan | Layak | 36 |
| S2 | Update delay + saluran rilis | Optional | 36 |
| S3 | Bahasa UI (Indonesia/English) | Optional, **diambil** | 36 fondasi i18n; terjemahan menempel ke fase yang mengubah area itu |
| S4 | Window material, Reduce visual effects, Contrast target | Optional | 36 |
| S5 | Chat Behavior: antrean bawaan, scroll saat kirim, stop agen menganggur, lanjutkan setelah restart, auto-continue (B1) | Layak | 38 (+31b untuk B1) |
| S6 | Toggle inline visuals / artifact | Optional | 38 |
| S7 | Notifikasi: suara + suara kustom per kategori, volume, Suppress while focused, badge unread, peringatan sistem (disk hampir penuh, riwayat chat besar) | Layak | 32 (bersama B7, C7) |
| S8 | Keep awake: mode "saat agen bekerja" + chip status | Layak | 36 |
| S9 | Timer cache prompt | Optional | 38 |
| S10 | Kesegaran skill (Update available / Needs attention) | Optional | 36 |
| S11 | MCP per agen/per folder + impor dari config agen + `.mcp.json` folder | Layak | 37.5, 36 |
| S12 | Voice: pilih mikrofon, Test, Stop after silence, Hold/Toggle, Vocabulary, buang kata pengisi | Layak | 38 |
| S13 | Saldo/kredit provider | Optional | 36 |
| S14 | Browser: zoom/search engine/home page default, link routing | Layak | 34.7 |
| S15 | Berkas diagnostik untuk ditinjau (tanpa kirim otomatis) | Layak | 36 |
| S16 | Status izin mikrofon/kamera Windows | Optional | 36 |
| S17 | Soul + Memory per Bot (lihat, tambah, lupakan, riwayat, konflik) | Layak | 35 |
| S18 | Who can ask per Bot | Layak | 35 |
| S19 | Notifikasi per Bot | Layak | 35 |
| S20 | Proxy jaringan | Optional | 36 |
| S21 | Variabel lingkungan yang diteruskan ke agen CLI | Layak | 37 |
| S22 | Halaman Uninstall / pembersih | Layak | 36 |

**Keputusan pemilik 2026-12-15:**
- **Semua S1–S22 diambil**, termasuk semua butir Optional, di fase yang tertulis.
- **S3 bahasa UI: Indonesia + English.** Ini membatalkan penghapusan kamus id/en di D10.
  - Ada pemilih bahasa di Appearance.
  - Semua teks UI diterjemahkan lewat satu kamus. Pola Orca: `src/renderer/src/i18n/locales/*.json` + `translate()`, dan Settings search mencocokkan kata dalam bahasa asli.
  - Karena menyentuh hampir semua komponen, S3 dipecah: fondasi i18n (kamus + `t()` + pemilih) di 36, lalu terjemahan per area **menempel ke fase yang mengubah area itu**, supaya tiap berkas tidak disentuh dua kali. Berkas yang tidak disentuh fase mana pun diterjemahkan di satu irisan penyapu di akhir 36.

Ditolak dari Settings (sesuai pagar I5 dan keputusan 08): Servers/SSH/WSL, akun Orca/linked accounts/artifact publik/share skills, Git/Tasks/Integrations Jira-Bitbucket-Gitea-Azure, emulator, impor tema Ghostty/Warp/Kitty, folder trust otomatis (T-3), Pet/Star/Bun AOT.

## Belum terverifikasi

- Perilaku nyata fallback berantai, auto-continue, dan Full access dibuktikan worker di irisan masing-masing.
- Teks UI Orca diambil dari `en.json`; perilaku tiap setelan Orca tidak diuji langsung kecuali yang teramati di sesi bot ini (Orca 1.4.304).
