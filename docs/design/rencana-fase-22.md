# Rencana 14c, Fase 22, 22U, dan 23: kemampuan lanjutan, adopsi rujukan, perbaikan UI, mesin CLI di chat

Status: **rencana utuh, disusun 2026-11-17 setelah pemilik menjawab semua keputusan dan menyetujui mockup. Belum ada implementasi.** Diperbarui 2026-11-17: 22.5 diganti **Fase 23 "Mesin CLI di chat"** ([adr-cli-di-chat.md](adr-cli-di-chat.md), K-20..K-23), lalu **perbaikan UI dari audit UI 2026-11-17 digabung** (sub-fase 22U dan tabel lebur di §5; keputusan KT-1..KT-14 dan KU-1..KU-2 di §2), lalu **Fase 14c dipindah ke sini** dari bagian L10 [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (keputusan KI-1..KI-4 di §2). Dokumen ini adalah satu-satunya sumber pelaksanaan Fase 14c, 22, 22U, dan 23.

Laporan audit UI (91 temuan, ID `L-`, `K-`, `C-`, `I-`, `N-`, `T-`, `S-`, `P-`, `D-`, `X-`, `W-`, `R-`, `DK-`, `NT-`, `E-`, `Q-`) ada di cabang `claude/audit-ui-works-b40c33`, berkas `docs/design/audit-ui-2026-11-17.md` (belum di `main`). Rencana ini memuat ringkasan tiap temuan yang dikerjakan, sehingga brief tidak bergantung pada cabang itu; sesi boleh membaca laporan lewat `git show origin/claude/audit-ui-works-b40c33:docs/design/audit-ui-2026-11-17.md` untuk bukti `path:baris`. Bila berbeda dengan [rencana-adopsi-rujukan.md](rencana-adopsi-rujukan.md), dokumen ini yang berlaku; dokumen itu tinggal sebagai catatan asal-usul keputusan.

Bahan:
- Temuan: [audit-rujukan-eksternal.md](audit-rujukan-eksternal.md) (ID `S1`, `C3-b`, dst.) dan [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md) (ID `M-38`, dst.).
- Keputusan pemilik: tabel §2 di bawah (asal: rencana-adopsi-rujukan.md §6).
- UI: [mockup-fase-22.html](mockup-fase-22.html), disetujui pemilik 2026-11-17. **Mockup adalah sumber kebenaran** untuk tata letak, teks, dan keadaan. Bila mockup diam atau bertentangan dengan `apple-design.md`, sesi berhenti dan bertanya.

`docs/PLAN.md` belum diubah; baris Fase 22 ditambahkan oleh sub-fase 22.0.

**Disetujui pemilik 2026-11-19 (bentuk pane; dua pertanyaan grup model di audit §6.2 masih menunggu):** irisan baru **22.2-r "Models & keys ringkas"** (audit: [audit-models-keys-ringkas.md](audit-models-keys-ringkas.md), mockup: tab Settings › Models & keys di [mockup-fase-22.html](mockup-fase-22.html)). Perubahan rencana akibatnya ada di §4, §5 22.2, dan tabel lebur 22U; baris yang bertanda "(usulan)" masih menunggu pemilik.

## 1. Tujuan dan batas

Fase 22 menutup dua celah keamanan yang ditemukan audit (memori tersimpan otomatis dari sumber luar; token Claude dipakai bersama), mempermudah penambahan provider, memberi kontrol gaya jawaban, dan menambah enam butir kecil dari inventaris fitur. Lapisan: Kemampuan. Dua rilis: **1.12.0** dan **1.13.0**.

Fase 14c mengerjakan tujuh butir yang ditunda dari 14b (AS-38 sampai AS-44): Stop yang membunuh proses, output tool mengalir, biaya per tool call, izin kedaluwarsa proaktif, retry per langkah, steer, dan progres di Telegram/WhatsApp. Lapisan: Kemampuan. Rilis **1.11.0**. Fondasi ini dipakai lagi oleh Fase 22 (batas belanja membaca tabel biaya AS-43) dan Fase 23 (Stop, steer, izin kedaluwarsa, dan progres kanal berlaku juga untuk mesin CLI).

Sub-fase 22U memperbaiki ketidaksesuaian, inkonsistensi, dan bug UI yang ditemukan audit UI, dan menyederhanakan UI untuk pemula. Lapisan: Permukaan. Dikerjakan setelah 14c dan sebelum irisan Fase 22 yang menyentuh berkas sama; temuan di pane yang memang diubah Fase 22/23 dilebur ke irisan itu, bukan dikerjakan dua kali. Masuk rilis 1.12.0, kecuali sapuan teks (U-H) di 1.13.0.

Fase 23 menjadikan Works GUI untuk Claude Code dan Codex: pemilik memilih CLI dan modelnya di pemilih model composer, CLI menjadi mesin agent percakapan itu, dan semua tool Works tersedia untuknya lewat MCP dengan kartu izin Works sebagai satu-satunya pintu. Rilis **1.14.0**. Rancangan: [adr-cli-di-chat.md](adr-cli-di-chat.md).

Tidak termasuk (alasan di dokumen bahan): login langganan sebagai provider model (CLI dengan login-nya sendiri bukan provider), endpoint `/v1`, adapter provider baru, aplikasi seluler asli, identitas Ed25519 per perangkat, ACP/PTY, Claude Code sebagai "model mentah" di bawah loop agent Works, adu hasil agent (tetap 15.12-g), proxy kompresi, platform pesan baru, perbaikan otomatis oleh diagnostik, membunuh tugas berjalan lewat henti darurat, batas belanja per provider.

## 2. Keputusan pemilik yang mengikat

| ID | Keputusan |
|---|---|
| K-1 | Fase 22 setelah 14c (1.11.0). Yang boleh mulai sekarang hanya 22.0; mockup steer (14c-0) sudah disetujui. |
| K-2 | Giliran "bersumber luar" = web, browser, lampiran, `read_file` di luar folder kerja. **MCP dan `coding_agent` tidak termasuk.** |
| K-3 | Tidak ada mode belajar "tinjau dulu". |
| K-4 | Works berhenti menyimpan token Claude; CLI memakai login-nya sendiri. Dilaksanakan di Fase 23 (23-a, 23-g). |
| K-5 | Codex CLI ditambahkan, memakai login ChatGPT milik CLI. Dilaksanakan di Fase 23 (23-e). |
| K-6 | Coding rules memakai **salinan teks Ponytail** (MIT), mati bawaan, level Off/Lite/Full/Ultra. |
| K-7 | Level Terse memakai **salinan teks Caveman** (Apache-2.0); dibatalkan bila hemat token keluaran < 10% terhadap Brief. |
| K-8 | Preset provider seluas mungkin, provider lokal di urutan teratas, ditambah katalog model otomatis. |
| K-9 | Model baru tidak otomatis masuk rute peran. |
| K-10 | Kompresi 15.10 tetap mode bayangan. Diputuskan `on`/`off` oleh pemilik di 22.6-d, saat angka tampil di pane Usage yang dirombak. Bukan sub-fase. |
| K-11 | Perangkat lama tetap bisa menyetujui; perangkat baru bawaan boleh menyetujui. |
| K-12 | Web Push: ADR dan spike di HP pemilik dulu. |
| K-13 | OSV tidak terjangkau: pemasangan lanjut dengan peringatan; advisori `MAL-` selalu menolak. |
| K-14 | Henti darurat: jadwal, proactive, webhook, belajar latar, pesan masuk kanal. Tugas berjalan tidak dibunuh. |
| K-15 | Diagnostik hanya-baca, dijalankan manual. |
| K-16 | Web search cadangan: Brave Search API. |
| K-17 | Batas bulanan: notifikasi pada 80% dan 100%; pada 100% pemicu otomatis berhenti, chat tetap jalan. |
| K-18 | 22.6-a, -b, -d di 1.12.0; 22.6-c, -e, -f di 1.13.0. |
| K-19 | Katalog model dari OpenRouter dan models.dev. |
| K-20 | Semua tool Works tersedia untuk CLI lewat MCP sejak awal; tool tulis lewat kartu izin Works. |
| K-21 | Folder kerja CLI dipilih per percakapan dari folder di Access; tanpa folder CLI tetap mengobrol dan memakai tool Works; folder bisa dipilih atau diganti di tengah sesi. |
| K-22 | 22.5 diganti Fase 23 (rilis 1.14.0 setelah 1.13.0). `coding_agent` lama tetap sampai mesin baru stabil, lalu memakai mesin yang sama. |
| K-23 | Jadwal, webhook, dan kanal boleh memakai CLI (mati bawaan per jadwal/kanal, batas run harian). |
| K-24 | `cli_engine/` netral vendor sejak awal (23-a0); mesin lain dan ACP cukup satu adapter kelak, tidak dibangun sekarang ([arsitektur-mesin-agent.md](arsitektur-mesin-agent.md)). |
| KT-1 | Agen disebut **"Works"** di semua teks UI (bukan "the agent" / "the assistant"). |
| KT-2 | Tab Tasks › Notifications dihapus (isinya sudah "Updates" di Inbox). |
| KT-3 | Catatan "moved here from …" di kartu Settings dihapus sekarang. |
| KT-4 | 17 pane Settings tetap seperti sekarang, navigasi dipermudah: daftar menggulir otomatis ke pane aktif, dan satu kalimat penjelas di bawah judul tiap pane. |
| KT-5 | Menu ⋯ chat: 12 butir tetap di menu utama, dikelompokkan dengan pemisah saja. |
| KT-6 | Ikon toolbar chat (Browser, Folder, Terminal, More, Session rail) tetap persis. |
| KT-7 | Angka px di deskripsi Appearance tetap. |
| KT-8 | "Run code" dan "Import from another agent" tetap di Developer mode. |
| KT-9 | Jawaban sebagai elemen tombol untuk kartu Sources tetap persis (C-04 tidak diubah). |
| KT-10 | Knowledge menjadi satu halaman dengan segmen Memory dan Skills & tools; sub-tab Skills & tools di dalamnya. |
| KT-11 | "Installed · N" hanya menghitung yang dipasang pengguna (skill, plugin, server). |
| KT-12 | Pemeriksa ejaan composer: Inggris + Indonesia. |
| KT-13 | Tab Waiting: satu daftar antrean berlabel jenis; formulir pasang pindah ke tombol "Add…". |
| KT-14 | Judul butir katalog tetap slug. |
| KT-15 | Pane Notifications: satu sakelar utama; 12 sakelar rinci di balik "Customize" (NT-03). |
| KT-16 | Templat contoh Workflows tidak dikerjakan sekarang; masuk cadangan (T-07). |
| KT-17 | Memory: cari saat mengetik tanpa tombol Search; "importance" hanya tampil di rincian memori (sisa N-01). |
| KI-1 | Fase 14c pindah ke dokumen ini (§5 "14c"); bagian L10 rencana-14b-lanjutan hanya menunjuk ke sini. |
| KI-2 | Tabel biaya per panggilan dari AS-43 menjadi satu-satunya sumber biaya. 22.6-d membaca darinya. Run mesin CLI (Fase 23) dicatat di tabel yang sama dengan jumlah giliran dan biaya kosong. |
| KI-3 | Mockup steer (L0-14c.1) dibuat sekarang, sebelum 14c dimulai. Satu UI untuk semua mesin: Works dan Codex menyisipkan arahan ke giliran yang berjalan; Claude Code mengantre arahan ke giliran berikut. |
| KI-4 | Tingkat detail progres per kanal (AS-38) diatur di kartu kanal di pane Remote, bukan di pane Notifications. |
| KU-1 | Pola penyederhanaan diterima: form tertutup bawaan; baris daftar maks. dua tombol, sisanya di menu ⋯ baris; istilah ramah (kamus di §3); 3–4 chip contoh di landing chat. |
| KU-2 | Rincian teknis di pane umum masuk bagian "Advanced" terlipat di pane yang sama (bukan Developer mode). |
| K-V1 | Sheet tiga langkah; form lama di balik "Advanced…". |
| K-V2, K-V2b | Answer length di pane Chat (segmented, empat nilai); Coding rules di pane Coding agents. |
| K-V3 | Satu baris per perangkat: `Switch` Can approve, lencana Notifications, menu ⋯ Revoke. |
| K-V4 | Lencana "Local" dan "Free tier". |
| K-V5 | `Switch` Pause automations di puncak pane Automations dan di menu tray. **Health checks adalah kartu di pane Diagnostics yang sudah ada** (koreksi yang disetujui lewat mockup). |
| K-V6 | Banner di atas composer saat batas terlampaui. |
| Mockup | Izin perangkat baru diatur dari desktop (sakelar "New devices can approve actions"), bukan dari HP. Kartu Model catalog hanya punya Refresh manual sampai ADR 22.2-e0 memutuskan lain. |

## 3. Aturan kerja

Mengikuti `CLAUDE.md` dan §0 `docs/PLAN.md`. Yang khusus fase ini:

- Satu irisan = satu worktree = satu cabang `fase-22-<irisan>-<slug>` = satu PR. Sesi berhenti di PR; merge hanya dengan izin pemilik per PR dan CI hijau.
- Brief tiap sesi menyalin baris irisannya dari §5, menyebut dokumen ini, bagian mockup yang relevan, dan aturan graphify/zvec dari `CLAUDE.md`.
- Tiap irisan dibuka dengan **audit mini** (≤ 30 menit, hanya baca): memastikan nama berkas dan fungsi di kolom Berkas masih benar pada `main` saat itu. Nama berkas di sini diambil pada HEAD `477c0327`; 14c akan mengubah sebagian. Bila berbeda jauh, sesi berhenti dan melapor.
- Uji: bertahap ringan. Backend lewat `run_offline_tests.py` per berkas test yang disentuh; UI lewat vitest per folder (`maxWorkers=2`); suite penuh di CI. Irisan UI diuji di Electron nyata, terang dan gelap, lebar 720/1280/1920, semua keadaan yang ada di mockup. Paling banyak tiga uji Electron bersamaan.
- Skrip tidak pernah menyentuh database aplikasi; uji memakai `WORKS_DATA_DIR` sementara.
- UI: token dan komponen bersama saja, teks Inggris sentence case, satu tombol primary per pane, teks tampil dibuat klien dari `kind`/`code` (K6). Kasus baru dicatat di `apple-design.md` §11 oleh irisan yang membuatnya.
- Fitur berisiko mati bawaan. Irisan keamanan (bertanda 🔒) diaudit dengan skill yang disebut sebelum PR dibuka.
- Migrasi: nomor kosong berikutnya saat dokumen ini ditulis adalah `0076`; nomor pasti diambil saat irisan dimulai.
- **Teks UI baru di semua irisan** (Fase 22, 22U, 23) sudah mengikuti keputusan teks: agen disebut "Works" (KT-1); tanggal lewat pembantu `formatWhen()` dari U-0, tidak `toLocaleString()` tanpa locale; "…" bukan "..."; sentence case; istilah ramah dari kamus berikut (KU-1):

  | Hindari di layar pengguna | Pakai |
  |---|---|
  | MCP server | Connector |
  | Compact | Shorten history |
  | Fork | Branch from here |
  | Tool hooks | Scripts around tools |
  | Webhook | Start from another app |
  | Manifest folder | Your own catalog folder |
  | id tool (`web_search`, `run_shell`) | nama ramah dari `lib/tool-descriptions.ts` ("Search the web", "Run a command"); id hanya di rincian |
  | regex mentah di kartu izin | kalimat ("Always allow `npm run build` for this job") |

  Istilah di Developer mode dan pane "Advanced" boleh tetap teknis.
- **Form dan daftar (KU-1):** form tambah tertutup sampai tombolnya ditekan; baris daftar paling banyak dua tombol, sisanya di menu ⋯ baris; rincian teknis di bagian "Advanced" terlipat (KU-2).
- Model sesi: lihat kolom Sesi. "S-m" = Sonnet medium, "S-h" = Sonnet high, "H-m" = Haiku medium.

## 4. Urutan

Gelombang berikutnya baru dibuka setelah semua PR gelombang sebelumnya di-merge dan pemilik memberi aba-aba. Irisan dalam satu gelombang tidak menyentuh berkas yang sama.

| Gelombang | Irisan | Catatan |
|---|---|---|
| G0 (sekarang) | 22.0 | Hanya dokumen (14c-0 selesai di PR 664) |
| GC1 | 14c-1 (AS-40) · 14c-9 | Fondasi proses; dipakai Fase 23. 14c-9 hanya UI chat, tidak bersinggungan dengan 14c-1 |
| GC2 | 14c-2 (AS-39) | |
| GC3 | 14c-3 (AS-43) | Berhenti: skema disetujui pemilik |
| GC4 | 14c-4 (AS-44) | |
| GC4b | 14c-4b | Perbaikan sisa 14c-4; sebelum GC5 |
| GC5 | 14c-5 (AS-41) | |
| GC6 | 14c-6 (AS-42) | Mengikuti mockup 14c-0 |
| GC7 | 14c-7a · lalu 14c-7b | Telegram lalu WhatsApp (berkas gateway dan `remote-section.tsx` sama) |
| R0 | Rilis **1.11.0** | Prosedur rilis di PLAN |
| GU1 | U-0 | Sendirian: menyentuh banyak berkas UI |
| GU2 | U-settings · U-knowledge · U-tasks · U-inbox · U-chat · U-sidebar · U-panes-a · U-panes-b · U-desktop-panes · U-menu | Berkas tidak tumpang tindih (tabel 22U); paling banyak tiga uji Electron bersamaan |
| G1 | 22.1-a 🔒 · 22.2-a · 22.2-e0 (ADR) · 22.3-a · 22.6-a 🔒 · 22.6-b 🔒 | 22.2-e0 berhenti menunggu pemilik |
| G2 | 22.1-b 🔒 · 22.2-b · 22.3-b · 22.6-d | 22.6-d setelah 22.6-b (berkas pemicu sama) |
| G3 | 22.2-c · **22.2-r** *(disetujui pemilik 2026-11-19)* · 22.3-c | 22.3-c setelah 22.3-b (`prompt_modules.py`). 22.2-r hanya menyentuh UI (`providers-section.tsx`, `keys-section.tsx`, `routes/settings.tsx`), tidak bersinggungan dengan 22.2-c (backend). 22.2-r mengikuti mockup yang disetujui |
| G4 | 22.2-d · 22.2-e | 22.2-e hanya bila ADR disetujui. **Disetujui pemilik 2026-11-19:** keduanya memakai tata letak 22.2-r; karena sama-sama menyentuh `providers-section.tsx`, 22.2-d lalu 22.2-e berurutan, bukan paralel |
| R1 | Rilis **1.12.0** | Prosedur rilis di PLAN |
| G5 | 22.4-0 (ADR + spike) · 22.6-c · 22.6-e · 22.6-f | ADR berhenti menunggu pemilik |
| G6 | 22.4-a 🔒 | |
| G7 | 22.4-b 🔒 | |
| G8 | 22.4-c | |
| GU3 | U-H (sapuan teks) | Sendirian, sesudah semua UI Fase 22 merge |
| R2 | Rilis **1.13.0** | |
| G9 | 23-0 (ADR + spike) | Berhenti menunggu pemilik |
| G10 | 23-a0, lalu 23-a | |
| G11 | 23-b 🔒 | |
| G12 | 23-c 🔒 · 23-d | 23-c di backend MCP, 23-d di UI dan rute folder |
| G13 | 23-e 🔒 · 23-g 🔒 | 23-g tidak mengubah `cli_engine/` |
| G14 | 23-f 🔒 | |
| G15 | 23-h (audit) | |
| R3 | Rilis **1.14.0** | |

Berkas yang dipakai lebih dari satu irisan (alasan urutan): `executor.py`, `process_manager.py` (14c-1, 14c-2, lalu 23-a); `usage-section.tsx` (14c-3, lalu 22.6-d); `telegram_gateway.py`, `whatsapp_gateway.py` (14c-7, 22.6-b, lalu 23-f); `scheduler.py`, `proactive.py`, `webhooks.py` (22.6-b, 22.6-d, lalu 23-f); `provider_admin.py`, `routers/providers.py` (22.2-a, -b, -c, -e berurutan); **disetujui 2026-11-19:** `providers-section.tsx`, `keys-section.tsx`, `routes/settings.tsx` (22.2-r, lalu 22.2-d, lalu 22.2-e; 22.6-e menambah baris Brave Search di `keys-section.tsx` sesudah 22.2-r; 23-g menghapus baris Claude Code token); `prompt_modules.py` (22.3-b lalu -c); `external_agents.py`, `tools_coding_agent.py`, `external-agents-section.tsx` (22.3-b lalu 23-g); `remote-section.tsx` (14c-7, lalu 22.4-a dst.), `store/remote.py` (22.4-a, -b, -c berurutan); `notifier.py` (22.6-d lalu 22.4-b); `mcp_serve.py` (23-b lalu 23-c); `model-picker.tsx` dan composer (23-d sendiri); gateway kanal (22.6-b lalu 23-f). UI: `components/ui/button.tsx` dan semua pemanggil `toLocaleString` (U-0 sendirian, sebelum apa pun); `app-commands.json` (U-menu di GU2, lalu 22.6-b); `chat-section.tsx`, `learning-card.tsx`, `usage-section.tsx`, `automations-section.tsx` dan kartunya, `remote-section.tsx`, `diagnostics-section.tsx`, `providers-section.tsx`, `keys-section.tsx`, `external-agents-section.tsx` (tidak disentuh 22U; temuannya dilebur ke irisan Fase 22, tabel lebur §5); `tasks/activity-tab.tsx` (U-tasks saja; `question-card.tsx` milik U-chat); seluruh `apps/ui/src` (U-H terakhir).

## 5. Sub-fase

Path backend tanpa awalan berada di `services/agent/`; path UI tanpa awalan berada di `apps/ui/src/`.

### 22.0 Perbaikan dokumen status (sekarang)

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.0 | Baris Fase 15 di tabel fase PLAN ditulis selesai (bukti di §8 `docs/PLAN.md`). Baris 14c dan baris baru Fase 22, 22U, dan 23 menunjuk dokumen ini. Tiap baris 1–16 `parity.md` bertanda selesai dengan sub-fase penutupnya. Bagian "Status migrasi" `providers.md` disamakan dengan `provider_router._build`. `apple-design.md`: §3.2 urutan ikon toolbar chat disamakan dengan kode (Globe · Folder · Terminal · ⋯ · Rail, audit K-02); §10 butir 4 tidak lagi menyebut wizard `#/setup` yang sudah dihapus (P-01). | `docs/PLAN.md`, `docs/design/parity.md`, `services/agent/docs/providers.md`, `docs/design/apple-design.md` | Empat dokumen sesuai kode; tidak ada perubahan lain | `test_docs_sync.py` | H-m |

Titik berhenti: PR dibuka.

### 14c Kemampuan lanjutan (1.11.0)

Dipindah dari L10 [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (KI-1); isinya sama, ditambah kolom keterkaitan dengan Fase 22/23. Model: Sonnet high, kecuali disebut lain. Mockup: tab "Steer" di `mockup-fase-22.html` (14c-0).

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 14c-0 ✅ | **Mockup steer (L0-14c.1, KI-3), disetujui pemilik 2026-11-17.** Composer tetap bisa diketik saat giliran berjalan. Kirim = steer; pesan tampil di transkrip dengan tanda "Steer". Keadaan: menunggu langkah berikutnya, sudah disisipkan, diantre ke giliran berikut (Claude Code), dibatalkan oleh Stop. | `docs/design/mockup-fase-22.html` | Pemilik menyetujui mockup | Uji mockup di browser tanpa galat konsol | main chat |
| 14c-1 | **AS-40 Stop yang membunuh proses.** Handle proses disimpan per run. Saat `cancel_event`, pohon proses Windows dimatikan (Job Object lewat `process_manager`, atau `taskkill /T /F` tanpa shell) dalam 5 dtk. Worker subagen memeriksa `cancel_event` di antara langkah. Kartu `cancelled` kembali berbunyi "Stopped". **Dipakai lagi** oleh proses CLI di 23-a. | `executor.py`, `process_manager.py`, worker subagen | `ping -t` mati < 5 dtk; subagen berhenti | Test proses nyata di Windows; test subagen | S-h |
| 14c-2 | **AS-39 Output tool mengalir.** Thread pembaca per stream; output digabung tiap 50 ms menjadi frame `tool_output` (maks. 8 KB per frame); batas total dan penyimpanan hasil akhir tetap. UI menambahkan chunk ke `.out` kartu activity. **Dipakai lagi** oleh penerjemah event CLI (23-a). | `executor.py`, `chat_pipeline/*`, kartu activity | Output perintah panjang muncul bertahap | Urutan frame; batas | S-h |
| 14c-3 | **AS-43 Biaya per tool call (KI-2).** Tabel baru per panggilan provider: run, giliran, tool, token, biaya, dan mesin (`works`, kelak `claude_code`/`codex`, dengan biaya kosong). Agregat harian tetap. Tooltip `.usage` dan pane Usage menampilkan rincian. **BERHENTI:** skema disetujui pemilik. | `usage_*` (dipastikan di audit mini), migrasi *(baru)*, `components/settings/usage-section.tsx` | Satu sumber biaya yang bisa dibaca 22.6-d | Test agregasi; test migrasi | S-h |
| 14c-4 | **AS-44 Izin kedaluwarsa proaktif.** Penjadwal pembersih `pending_tool_calls` tiap 30 dtk. Saat kedaluwarsa, pesan "not run" dikirim ke kanal asal; kartu menjadi Expired. **Di Fase 23**, izin yang kedaluwarsa dijawab "deny" ke CLI (23-b). | `pending_tool_calls` store, penjadwal, kartu izin | Kartu Expired tanpa interaksi pengguna | Waktu dipalsukan | S-m |
| 14c-4b | **Perbaikan sisa 14c-4.** (1) Izin yang ditutup karena kedaluwarsa saat dibaca (`pending-question`) juga mengirim pesan "not run" ke kanal asal (WhatsApp, Telegram), lewat fungsi finalisasi yang sama dengan penyapu dan tetap sekali kirim (dedupe). (2) Status `approval_expired` di kartu aktivitas ditampilkan sebagai kalimat yang jelas, bukan teks mentah "Failed (approval_expired)"; teks mengikuti pola kartu Expired yang sudah ada, pilihan visual baru ditanyakan ke pemilik. | `pending_expiry.py`, rute pending-question, kartu aktivitas | Satu pesan "not run" per izin dari dua jalur; tanpa teks kode mentah di kartu | Test backend dua jalur + dedupe; vitest kartu; uji Electron terang/gelap | S-m |
| 14c-5 | **AS-41 Retry per langkah.** Checkpoint per langkah tool; tombol Retry di kartu galat menjalankan ulang langkah yang sama dengan argumen yang sama, lewat izin yang sama (tier tidak naik). **Berhenti** bila loop model tidak bisa dilanjutkan dari checkpoint tanpa perubahan arsitektur. Tidak berlaku untuk mesin CLI. | loop agent, kartu galat | Retry tidak menaikkan tier | Test checkpoint | S-h |
| 14c-6 | **AS-42 Steer.** Kanal masuk ke loop yang berjalan; arahan disisipkan setelah tool berikutnya selesai, disimpan sebagai pesan user bertanda `steer`. UI sesuai mockup 14c-0. **Di Fase 23** UI yang sama dipakai: Codex lewat `turn/steer` (23-e), Claude Code mengantre ke giliran berikut (23-a). | loop agent, composer, transkrip | Semua keadaan mockup 14c-0 ada | Test loop; vitest composer; uji Electron | S-h |
| 14c-7a, 14c-7b | **AS-38 Progres di Telegram, lalu WhatsApp.** Gateway pindah ke streaming; satu gelembung progres disunting di tempat (Telegram 1 edit/dtk; WhatsApp mengikuti batas API yang dipakai); `typing` diperbarui. Tingkat detail per kanal di kartu kanal pane Remote (KI-4), digambar dulu di mockup pane Remote dan disetujui pemilik sebelum UI; 22.4-a mempertahankannya saat merapikan kartu. **Di Fase 23** run CLI dari kanal (23-f) memakai gelembung yang sama. | `telegram_gateway.py`, `whatsapp_gateway.py`, `components/settings/remote-section.tsx` | Satu gelembung per giliran, tidak melewati batas laju | Transport palsu: batas laju, giliran panjang, galat | S-h |
| 14c-9 | **Revisi pemilik 2026-11-17: baris aksi jawaban terakhir hanya saat hover.** Baris aksi (Copy, Retry, Branch, waktu, model/token) di jawaban bot terakhir sekarang selalu tampil (`alwaysVisible={isLast}`), sedangkan di jawaban lain hanya saat hover. Jawaban terakhir disamakan dengan jawaban lain: tersembunyi, tampil saat hover; tetap tampil saat fokus keyboard (`focus-within`) dan di layar sentuh (`[@media(hover:hover)]`, pola yang sudah ada). Prop `alwaysVisible` dihapus bila tidak ada pemanggil lain. | `components/chat-message-item.tsx`, `components/chat-actions.tsx` | Jawaban terakhir: baris aksi tersembunyi tanpa hover, tampil saat hover dan saat Tab ke tombolnya | vitest folder `components` (chat-actions/chat-message-item); uji Electron terang+gelap 720/1280/1920 | S-m |
| 14c-8 | **Rilis 1.11.0** seperti L9.2–L9.5, dengan cakupan 14c. | | | | S-m |

Titik berhenti: skema 14c-3; laporan bila 14c-5 butuh perubahan arsitektur.

### 22U Perbaikan UI dari audit UI 2026-11-17

Setelah 14c, sebelum G1. Mockup 14b tetap sumber kebenaran tampilan; perubahan yang tidak digambarkan mockup hanya yang diputuskan pemilik (KT-*, KU-*). Tiap irisan menulis keputusan barunya di `apple-design.md` §11. Uji Electron terang dan gelap, 720/1280/1920, untuk tiap layar yang disentuh. Teks mengikuti aturan teks §3.

| Irisan | Isi (ID audit) | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| U-0 | **Lapis dasar dan lintas halaman.** `Button` bawaan `secondary`; primary ditulis eksplisit, satu per tampilan (L-01, X-05; juga menurunkan primary di T-01, N-03, Memory); `Button` mendapat `size` yang menggantikan kelas tempelan (I-04). Pembantu `formatWhen()` (relatif di bawah 7 hari, "Nov 17" sesudahnya, jam tanpa detik, locale `en-US`) menggantikan 25 pemanggil `toLocaleString`/`toLocaleDateString` (X-03, T-02). Satu cara garis tipis `border-hairline` (L-02). Satu tinggi input 32 px (L-04). Hapus `describeError` di `kit.tsx`, pakai `lib/describe-error` (L-03). Teks segmen terpilih memakai `foreground` (kontras gelap, L-06). Area klik ≥ 24 px lewat padding untuk Switch, segmen, chip, tautan kecil (L-07). Sentence case menggantikan `uppercase tracking-wide` (L-05). `Spinner` berlabel menggantikan teks "Loading…"/"Connecting…" (L-10). "…" menggantikan "..." (C-07). | `components/ui/button.tsx`, `switch.tsx`, `segmented-control.tsx`, `components/kit.tsx`, `lib/format-when.ts` *(baru)*, `lib/describe-error.ts`, dan pemanggil di seluruh `apps/ui/src` | Tidak ada tampilan dengan lebih dari satu primary; tidak ada `toLocaleString()` tanpa locale; kontras dan area klik terukur lolos | `primary-buttons.test.ts` diperluas ke semua rute; `format-when.test.ts` *(baru)*; `design-tokens.test.ts`; lint; vitest per folder; `test:ui-sweep --tier quick`; uji Electron | S-h |
| U-settings | **Kerangka Settings (KT-4).** Daftar pane menggulir otomatis ke pane aktif di semua lebar (bagian dari S-01). Satu kalimat penjelas di bawah judul tiap pane, ditulis untuk pemula. Lencana "New" punya masa berlaku satu rilis (S-17). Di web-remote, rute Settings menampilkan "Settings are only on the computer" dengan tombol kembali (W-01). | `routes/settings.tsx`, `components/settings/pane-nav.tsx` | 17 pane tetap; pane aktif selalu terlihat di 720 px; tiap pane punya kalimat penjelas | `pane-nav.test.tsx`, `settings-panes.test.tsx`; uji Electron 720 | S-m |
| U-knowledge | **Knowledge satu halaman (KT-10).** Segmen Memory dan Skills & tools di satu halaman, sub-tab Skills & tools di dalamnya; rute lama dialihkan. "Installed · N" hanya menghitung yang dipasang pengguna (KT-11, N-02). Tab Waiting = satu daftar antrean berlabel jenis; formulir pasang skill/plugin pindah ke tombol "Add…" (KT-13, N-03). Memory: satu primary, kalimat "search index" dihapus, cari saat mengetik, "importance" hanya di rincian (N-01, KT-17). Label baris kata benda, tombol kata kerja (N-04). Nama tool ramah dengan id di rincian (N-05, KU-1). "Refresh list" dan "Check for updates" disatukan; slug katalog tetap (N-06, KT-14). Satu lencana usulan (N-07). | `routes/knowledge.tsx`, `routes/skills-tools.tsx`, `components/knowledge/*` | Dari Skills & tools bisa kembali ke Memory lewat segmen; Waiting punya satu primary | Vitest per tab; test pengalihan rute; uji Electron | S-h |
| U-tasks | **Tasks.** Tab Notifications dihapus (KT-2), rute lamanya dialihkan ke Inbox. URL `tab=audit` tanpa Developer mode dinormalkan (K-06). Baris Scheduled: Run now (secondary) dan Pause; Edit, History, Delete di menu ⋯ baris (T-01, KU-1). Activity: satu baris penyaring + menu jenis, label "Approval", judul kalimat ramah bukan id tool (T-03, Q-01 sisi Activity). Form New reminder di balik tombol (T-05, KU-1). Tombol tambah di Workflows setara Scheduled dan Reminders (T-06). Dialog New Schedule task: mencentang "Notify me through" atau "Notify me when it" membuat layar glitch dan halaman tertarik ke bawah (area putih di bawah dialog); audit akar penyebab dan perbaiki, uji Electron terang dan gelap (laporan pemilik 2026-11-18). | `routes/tasks.tsx`, `components/tasks/*` | Tasks = Scheduled, Reminders, Workflows, Activity (+ Audit log di Developer mode) | Vitest per tab; uji Electron | S-m |
| U-inbox | **Inbox.** Hapus anak kalimat "· one place for every approval" (I-01) dan "merged from Tasks › Notifications" (I-02). Baris Done tanpa opasitas; teks `muted-foreground` (I-03). Pertanyaan pilihan dijawab langsung di Inbox, sesuai §3.2 (I-05). Kalimat izin pekerjaan tanpa regex mentah (I-06). Lebar isi 768 px seperti halaman lain (K-07). | `components/inbox-page.tsx` (+ komponen butir Inbox) | Pertanyaan berpilihan bisa dijawab tanpa membuka chat; kontras baris Done ≥ 4,5:1 | Vitest butir Inbox; test kontras; uji Electron | S-m |
| U-chat | **Chat (selain pemilih model dan composer).** Landing: 3–4 chip contoh yang mengisi composer (C-01, KU-1). Menu ⋯ chat: 12 butir dengan pemisah kelompok (KT-5, C-03). Rail: kartu kosong disembunyikan, nilai ganda "Auto · Auto" diperbaiki, satu kalimat penjelas di Context (C-05); teks Sources tanpa nama vendor (C-06). Label "Chat actions" dan "Answer actions" (C-08). Dialog ekspor memakai `Button`, rentang pesan terlipat dengan bawaan seluruh chat (E-01). Kartu pertanyaan: "Affects" bukan "Touches", kosakata "Approval" (Q-01). Modal Search: "Search chats and memories…", `aria-modal` (K-04). Lencana mode di toolbar hanya untuk Plan dan Auto (K-08). Ikon toolbar tetap (KT-6); jawaban sebagai tombol tetap (KT-9). | `chat-landing-state.tsx`, `conversation-menu.tsx`, `inspector/*`, `chat-actions.tsx`, `chat-export-dialog.tsx`, `question-card/question-card.tsx`, `chat-history-search-modal.tsx`, `chat-toolbar-actions.tsx` | Semua keadaan di atas tampil di Electron | Vitest per komponen; `test:ui-sweep --tier quick`; uji Electron | S-h |
| U-sidebar | **Sidebar.** Chip filter kanal hanya tampil bila lebih dari satu kanal berisi percakapan (K-05). | `components/sidebar-recents.tsx` | Dengan satu kanal, chip tidak tampil | `sidebar-recents.test.tsx` | S-m |
| U-panes-a | **Appearance, Approvals, Data.** Nama ukuran seragam ("Large" di semua; angka px tetap, KT-7) (S-04). Approvals: nama peran sama dengan pane Models; form aturan di balik "Add rule" (S-10, KU-1). Data: "Old tool versions to keep" dan catatan audit log di bagian "Advanced" (S-14, KU-2). | `appearance-section.tsx`, `approvals-section.tsx`, `data-section.tsx` | Satu primary per pane; Advanced terlipat bawaan | Vitest tiap pane | S-m |
| U-panes-b | **Subagents, Browser & vault.** Subagents: batas angka di "Advanced limits" (KU-2), ikon `TriangleAlert` menggantikan karakter ⚠, `aria-label` sakelar tanpa baris baru, id profil (`peneliti`, `peringkas`) tidak tampil, baris profil maks. dua tombol (S-11, X-02 sisi UI, KU-1). Peringatan "risky tool mix" pada profil bawaan Researcher: penyebabnya dilaporkan di PR untuk diputuskan pemilik. Browser: tautan Playwright menunjuk Knowledge › Skills & tools (S-12); "incognito" menggantikan "private chats" (S-13). | `subagents-section.tsx`, `browser-section.tsx` | Tidak ada id Indonesia tampil; tautan menuju layar yang ada | Vitest tiap pane | S-m |
| U-desktop-panes | **Desktop, Notifications.** Desktop: "Works 1.x for Windows" (DK-01); satu sinyal untuk autostart, catatan "moved" dihapus (DK-02, KT-3); tes notifikasi pindah ke Notifications, Quit dipisah dari tombol perawatan, catatan Pyodide di "Advanced" (DK-03, KU-2). Notifications: satu sakelar utama, 12 sakelar rinci di balik "Customize" (NT-03, KT-15); sakelar dalam grup yang mati benar-benar `disabled` (NT-01, bug); label jam "10:00 PM" dengan nilai tetap "22:00" (NT-02). | `desktop-section.tsx`, `notifications-section.tsx` | Sakelar di grup mati tidak bisa diubah lewat keyboard | Vitest; uji Electron (pane khusus desktop) | S-m |
| U-menu | **Menu, tray, context menu desktop.** Uji bentrok `Ctrl+W` antara Close Window dan tutup tab side chat di Electron, perbaiki bila bentrok (D-01). Menu Help: Keyboard Shortcuts (`Ctrl+/`); padanan menu untuk Side chat dan Knowledge (D-02). "Show or Hide Sidebar" (D-03). Kapitalisasi menu dan tray seragam (D-04). Pemeriksa ejaan `en-US` + `id` (KT-12, D-05). | `apps/desktop/src/app-menu.mjs`, `app-commands.json`, `tray-menu.mjs`, `context-menu.mjs` | Setiap perintah UI punya padanan menu; ejaan Indonesia tidak bergaris merah | `apps/desktop/test/*` (registri perintah); uji Electron | S-m |
| U-H | **Sapuan teks (GU3).** Agen disebut "Works" di semua teks (KT-1, X-04); kamus istilah ramah §3 diterapkan pada teks yang belum tersentuh irisan lain (X-01); sisa "...", huruf kapital, dan string Indonesia (X-02). | seluruh `apps/ui/src`, `lib/tool-descriptions.ts` | Pemindai teks menemukan 0 "the agent"/"the assistant" di teks tampil (selain kutipan model) | Test pemindai string (perluas pemindai Indonesia 14.5-d dengan daftar istilah); vitest per folder | S-m |

**Temuan audit UI yang dilebur ke irisan Fase 22/23** (brief irisan itu menyalin baris ini):

| Irisan | Temuan tambahan yang dikerjakan di sana |
|---|---|
| 22.1-a | Catatan "moved here from …" di `learning-card.tsx` dihapus (S-03, KT-3) |
| 22.2-b | String Indonesia `routers/secrets.py:36` ("nilai terenkripsi di database") menjadi Inggris (X-02) |
| 22.2-d | Kartu API keys dikelompokkan per kegunaan; "Add another key" dan rujukan `secret:` di balik "Advanced"; token Telegram hanya di Remote (S-06). Banner "Finish setup" (`setup-banner.tsx`) membuka sheet Add provider (P-03). Deskripsi peran tidak mengulang judulnya. **Disetujui pemilik 2026-11-19:** pengelompokan kunci, "Advanced", dan deskripsi peran pindah ke 22.2-r; 22.2-d tinggal penyaringan token Telegram (S-06), banner (P-03), dan sheet |
| 22.3-a | S-05 tertutup: pane Chat mendapat Answer length |
| 22.4-a | Pane Remote: lencana status di kepala tiap kartu kanal, kalimat awam di awal, rincian teknis (listener, perintah serve, ffmpeg, WAV) di "Advanced" (R-01, KU-2); umpan balik "Copied" (R-02); label baris kata benda dan alasan sakelar nonaktif (R-03) |
| 22.6-b | Pane Automations: form Webhooks, Proactive checks, Tool hooks tertutup bawaan, deskripsi satu kalimat (S-15, KU-1); catatan "moved" di kartu proactive, tool hooks, webhooks dihapus (S-03) |
| 22.6-c | Kartu Connection ("Session token", "Backend address") hanya di Developer mode (S-18, aturan §3.2) |
| 22.6-d | S-07 tertutup oleh penegakan batas; kartu kompresi hanya di Developer mode (S-08, aturan §3.2); biaya 2 desimal, 4 hanya bila di bawah $0.01 (S-09); catatan "moved" di Usage dihapus (S-03) |
| 23-d | Nama model ramah di pemilih model, dengan tanda "needs a key" untuk provider tanpa kunci; id mentah panjang tidak terpotong tanpa nama (C-02, foto pemilik). Tooltip Attach "Attach files (up to 5)", rincian saat berkas ditolak (C-09) |

**Tidak dikerjakan** (keputusan pemilik atau belum diputuskan): C-04 jawaban sebagai tombol (KT-9); toolbar chat (KT-6); angka px Appearance (KT-7); Run code dan Import tetap di Developer (KT-8); slug katalog (KT-14); kolom cari dan label grup Settings di jendela sempit (bagian lain S-01, tidak dipilih di KT-4); T-07 templat workflow (KT-16, cadangan §8).

### 22.1 Memori: gerbang asal dan pola anti-racun 🔒

Menutup temuan S2. Audit: `securitymaxxing:diff` + `securitymaxxing:llm`.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.1-a | **Gerbang asal.** `learning.review_after_turn` menerima `trace` yang sudah ada. Bila giliran memanggil tool di satu konstanta `UNTRUSTED_SOURCE_TOOLS` (`web_search`, `web_extract`, tool browser, `view_image` atas lampiran, `read_file` di luar folder kerja), usulan memori masuk `pending` dengan `reason = untrusted_source` dan `source_kind` (`web`/`browser`/`attachment`/`outside_file`). Ekstraksi saat flush kompaksi mengikuti aturan yang sama. Kartu "Waiting for you" menampilkan alasannya dari `source_kind`. | `learning.py`, `learning_turn.py`, `routers/learning.py`, `components/settings/learning-card.tsx`, `docs/security-model.md`, `docs/memory.md` | Giliran dengan `web_search` di `trace` tidak menambah baris `agent_memories`; usulannya `pending`. Giliran bersih tetap simpan otomatis. `security-model.md` mencatat MCP dan `coding_agent` sebagai risiko yang diterima pemilik (K-2). | `test_learning_pipeline_21_5.py`: trace bersih; satu kasus per tool di konstanta; MCP dan `coding_agent` tetap simpan otomatis; flush kompaksi. `learning-card.test.tsx` | S-h |
| 22.1-b | **Pola tambahan** di `injection_scan.py`, ditulis sendiri dari kategori: eksfiltrasi rahasia, pengalihan peran, perintah memanggil tool, URL dengan data tertanam. Tiap pola berbatas panjang. | `injection_scan.py` | Contoh serangan ditolak; vonis korpus skill terpasang dan `AGENTS.md` uji tidak berubah | Berkas test baru (positif dan negatif per pola); pemindai dijalankan pada `fixtures/skills/`, jumlah salah positif ditulis di PR | S-m |

Mockup: Settings › Personal. Titik berhenti: pemilik meninjau jumlah salah positif 22.1-b sebelum merge.

### 22.2 Provider: preset, tambah cepat, katalog model

Tanpa migrasi kecuali 22.2-e: satu migrasi (`usage_calls.price_source`, ADR `ARCHITECTURE.md` §9.4 D-5; skema disetujui pemilik saat irisan berhenti untuk skema).

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.2-a | **Data preset.** `catalog/provider_presets.json` *(baru)*: `id`, `name`, `kind`, `base_url`, `secret_name`, `key_page_url`, `local` (bool), `free_tier` (bool), `group`. Provider lokal dulu (Ollama, LM Studio, llama.cpp server, Jan, vLLM), lalu cloud sebanyak yang `base_url` dan halaman kuncinya terverifikasi dari dokumentasi resmi provider pada hari itu; yang tidak terverifikasi tidak dimasukkan. Loader murni + `GET /api/providers/presets`. Rute tidak masuk daftar putih remote. | `provider_presets.py` *(baru)*, `routers/providers.py`, `catalog/provider_presets.json` *(baru)* | Loader menolak id ganda, `kind` tak dikenal, `base_url` bukan https (kecuali localhost untuk `local`). PR memuat tabel sumber verifikasi tiap preset | Test loader; `test_route_inventory.py`; `test_shipped_manifest.py` | S-m |
| 22.2-b | **Uji sambungan dan daftar model.** `POST /api/providers/probe` (`kind`, `base_url`, nama rahasia atau kunci sementara; kunci boleh kosong untuk lokal) memanggil daftar model provider. Batas waktu 15 detik, tanpa pengalihan, badan dibatasi, kunci tidak dikembalikan atau dicatat. Alamat lokal hanya `localhost`/`127.0.0.1`/`[::1]`; alamat lain wajib publik (pakai penjaga `web_extract`). `check_key` lama memakai fungsi yang sama. | `routers/secrets.py`, `provider_admin.py`, `url_fetch.py` | Kunci salah → `key_rejected`; lokal tidak menjawab → `not_reachable`; provider tanpa daftar model → `no_model_list`, alur tetap bisa lanjut | `test_providers_http.py` dengan transport palsu: 200, 401, 404, batas waktu, respons raksasa, pengalihan, alamat privat non-lokal ditolak | S-h |
| 22.2-c | **Tambah cepat.** `POST /api/providers/quick-add` (preset id atau isian kustom, kunci, model terpilih): satu transaksi yang menyimpan rahasia, membuat provider, mendaftarkan model. **Tidak menyentuh rute peran** (K-9). Gagal di tengah = tidak ada sisa. | `provider_admin.py`, `routers/providers.py` | Setelah satu panggilan, model muncul di pemilih model chat dan tidak di rute mana pun | `test_providers_core.py`: jalur bahagia, rollback, id bentrok; `test_logging_privacy.py` (kunci tidak di respons/log/audit) | S-m |
| 22.2-r *(disetujui pemilik 2026-11-19; butir grup model bertanda "(usulan)" menunggu pemilik)* | **Models & keys ringkas.** Keputusan pemilik 2026-11-19; audit: [audit-models-keys-ringkas.md](audit-models-keys-ringkas.md); mockup: tab Settings › Models & keys. (1) Segmented control `[Providers & models | Roles | API keys]` di puncak pane, satu segmen tampil sekaligus; segmen bawaan Providers & models; `?section=keys` lama membuka segmen API keys. (2) Segmen Providers & models: kartu Providers (baris maks. dua tombol: Edit + menu ⋯ berisi Re-enable keys dan Delete…; kunci ditolak = tombol tunggal "Replace key" + ⋯; **Add provider menjadi `primary`**, satu-satunya primary pane, hanya di segmen ini, sesuai §11 2026-10-24 (temuan M-6 audit); Edit provider membuka sheet "by hand" yang sudah terisi); satu kartu **Models**: kolom "Search models" selalu ada dengan hitungan "N of M"; **model dikelompokkan per provider, tiap grup terlipat (nama + hitungan)**, di dalam grup 8 baris pertama lalu "Show all N models"; cari melintasi grup dan saat mencari grup yang punya hasil terbuka otomatis; (usulan: grup pertama dan grup yang memuat baris terbuka terbuka bawaan; urutan grup = urutan kartu Providers); satu baris per model (id mono, peran yang memakai, harga, chevron), klik membuka detail di tempat (accordion, satu terbuka sekaligus; Provider, Name at the provider, harga masuk/keluar, Price source, Max output tokens, Reads images, "Used by", **Save changes** + ⋯ Delete model…), **Add model** secondary di kepala kartu membuka baris baru di atas daftar, keadaan kosong dan hasil cari kosong; kartu Model catalog (kerangka dari mockup 22.2-e: Refresh, "Refresh automatically", catatan harga) di bawah Models, logikanya diisi 22.2-e. (3) Segmen Roles: kartu Roles tetap, deskripsi tidak mengulang judul. (4) Segmen API keys: satu kartu, kelompok AI models / Web search / Coding agents, baris = nama + keterangan + lencana + "…abcd" + ⋯ atau **Add key** (kolom tertutup sampai ditekan); "Advanced" terlipat memuat Add another key, penjelasan `secret:`, dan baris Storage; token Telegram tidak tampil (hanya di Remote, S-06). (5) Kalimat kosong "What this model can do." dihapus; teks mengikuti §3 (KU-1). Tanpa perubahan backend; kontrol sumber harga per model di detail baris menyusul di 22.2-e. `LONG_PANES` dan `settings-index.ts` disesuaikan agar pencarian pengaturan membuka segmen yang benar. | `components/settings/providers-section.tsx`, `components/settings/keys-section.tsx`, `routes/settings.tsx`, `lib/settings-index.ts`, `apple-design.md` §11 | Keadaan bawaan segmen Providers & models ≤ 1.150 px pada lebar 720 dengan 25 model; satu primary; baris provider dan model ≤ 2 tombol; tidak ada form terbuka bawaan; tanpa teks berulang; Electron terang dan gelap, 720/1280/1920, semua keadaan mockup | Vitest: `providers-cost.test.tsx`, `providers-keys.test.tsx`, `keys-section.test.tsx` diperbarui; berkas baru untuk segmen, grup (terlipat, buka otomatis saat cari), accordion (satu terbuka), kosong, "Show all" per grup; `primary-buttons.test.ts` (Add provider primary); test `settings-panes.test.tsx` dan `settings-index`; uji Electron | S-h |
| 22.2-d | **UI sheet tiga langkah** persis mockup: pilih provider (pencarian, hitungan "N of M", grup "On this computer" lalu "Cloud", lencana Local/Free tier) → sambungkan (kunci + "Get a key", atau alamat untuk lokal; galat inline) → pilih model (yang dianjurkan tercentang, harga, kapabilitas, "No price"). "Advanced…" membuka form lama. Tombol primary pane tetap satu ("Add provider"). **Disetujui pemilik 2026-11-19:** dikerjakan di atas tata letak 22.2-r (sheet dibuka dari tombol Add provider di kepala kartu Providers; Edit provider membuka sheet "by hand" yang sudah terisi); pengelompokan kunci, "Advanced" di API keys, dan deskripsi peran sudah 22.2-r; penyaringan token Telegram dan banner "Finish setup" tetap di sini. | `components/settings/providers-section.tsx`, `provider-quick-add.tsx` *(baru)*, `lib/settings-api.ts`, `apple-design.md` §11 | Menambah Ollama dan Groq tanpa mengetik ID, URL, atau `secret:`; baris baru bertulisan "not used by any role yet"; token Telegram tidak tampil di API keys | Vitest tiap langkah, galat probe, batal, Esc; `primary-buttons.test.ts`; uji Electron | S-h |
| 22.2-e0 | **ADR katalog model, BERHENTI.** `docs/ARCHITECTURE.md` bagian baru: syarat pakai endpoint model OpenRouter dan data models.dev (dibaca hari itu, dikutip dengan tanggal), bentuk cache lokal, kapan disegarkan (manual saja atau terjadwal), perilaku luring, apakah snapshot ikut installer dan ukurannya, aturan bila dua sumber memberi harga berbeda, dan pengaruhnya pada angka Usage dan 22.6-d. | `docs/ARCHITECTURE.md` | Pemilik menyetujui ADR | — | S-m |
| 22.2-e | **Katalog model** sesuai ADR `ARCHITECTURE.md` §9 (disetujui 2026-11-19: Refresh manual + harian saat dibuka bila salinan > 24 jam; installer hanya membawa snapshot models.dev, OpenRouter lewat Refresh; cache JSON di folder data; pilihan sumber harga per model di `app_settings`, satu kunci per model; `usage_calls.price_source` dengan satu migrasi). **Urutan dan titik berhenti:** (1) mockup pemilih sumber per model, lalu **BERHENTI** menunggu persetujuan pemilik; (2) skema migrasi `price_source`, **BERHENTI** untuk persetujuan skema; (3) kode. **Disetujui pemilik 2026-11-19:** kartu Model catalog di bawah kartu Models (kerangka dari 22.2-r) dan pemilih sumber harga di detail baris model (mockup 22.2-r: Price source Manual / models.dev / OpenRouter, hanya sumber yang punya entri); langkah (1) "mockup lalu BERHENTI" dianggap terpenuhi dan 22.2-e langsung ke langkah (2). Minimum yang sudah disetujui lewat mockup: kartu "Model catalog" dengan waktu pembaruan terakhir, tombol Refresh, keadaan gagal yang tetap memakai salinan terakhir, dan catatan bahwa harga OpenRouter bukan harga langsung. Harga dan kapabilitas dari katalog mengisi langkah 3 sheet dan harga model yang belum diisi pemilik; harga yang diisi manual tidak ditimpa; harga katalog tidak ditulis ke `provider_models`. Ukur snapshot models.dev dan catat di PR (> 5 MB: berhenti). | sesuai ADR; setidaknya `model_catalog.py` *(baru)*, `routers/providers.py`, `providers-section.tsx`, `store/migrations` *(baru)*, `provider_router.py`, `THIRD_PARTY_NOTICES.md`, `docs/PROVENANCE.md`, `docs/design/mockup-fase-22.html` | Tanpa jaringan, Works tetap jalan dengan salinan terakhir; harga manual menang | Test dengan transport palsu: segar, basi, rusak, raksasa, luring; test bahwa harga manual tidak tertimpa; test migrasi `price_source` pada salinan; test pilihan per model (`app_settings`) dan bawaan; test snapshot models.dev tanpa jaringan | S-h |

Mockup: Settings › Models & keys (termasuk sheet dan keadaan katalog); pemilih sumber per model ditambahkan di awal 22.2-e. **Disetujui pemilik 2026-11-19:** mockup versi ringkas (tiga segmen, model dikelompokkan per provider, accordion, pemilih sumber harga di detail model) ada untuk 22.2-r. Titik berhenti: tabel verifikasi preset ditinjau pemilik sebelum merge 22.2-a; ADR 22.2-e0 (disetujui); mockup pemilih dan skema `price_source` di 22.2-e.

### 22.3 Gaya jawaban dan aturan koding

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.3-a | **Answer length** di pane Chat: segmented control yang membaca dan menulis preferensi `response_length` yang sudah ada. Dirilis dengan tiga nilai (Brief / Standard / Detailed); nilai keempat ditambahkan 22.3-c. Bila nilai berasal dari chat, tampil keterangan "Set from a chat on …". | `components/settings/chat-section.tsx`, `lib/settings-api.ts`; backend hanya bila rute tulis preferensi belum ada | Mengubah kontrol mengubah profil respons giliran berikutnya | `chat-section.test.tsx`; test backend bahwa preferensi eksplisit mengalahkan kebiasaan terpelajar | S-m |
| 22.3-b | **Coding rules.** Pengaturan `coding_rules` = `off` (bawaan) / `lite` / `full` / `ultra`. Teks aturan disalin dari Ponytail `skills/ponytail/SKILL.md` pada SHA `96608e078b2d` ke satu berkas data, tanpa bagian yang khusus Claude Code (hook, perintah slash). Blok ditambahkan ke prompt `coding_agent` dan ke giliran yang memuat tool tulis berkas, di depan batas cache. Atribusi MIT di `THIRD_PARTY_NOTICES.md` dan `docs/PROVENANCE.md`. Kartu "Coding rules" di pane Coding agents dengan catatan "Rules text from Ponytail (MIT License)". | `coding_rules.py` *(baru)*, `tools_coding_agent.py`, `prompt_modules.py`, `routers/ui_settings.py`, `components/settings/external-agents-section.tsx`, `THIRD_PARTY_NOTICES.md`, `docs/PROVENANCE.md` | `off` menghasilkan prompt byte-identik dengan sekarang; level lain menambah tepat satu blok; chat biasa tidak menerima blok | `test_prompt_prefix.py`, `test_prompt_cache.py`, `test_coding_agent.py`; Vitest kartu | S-m |
| 22.3-c | **Level Terse.** Nilai keempat `response_length`. Blok gaya disalin dari Caveman `skills/caveman/SKILL.md` pada SHA `9b243662ff98`, tanpa bagian khusus host. Tidak berlaku untuk giliran berisiko tinggi, teks artefak, dan isi yang disimpan (dokumen, memori, pesan keluar). `NOTICE` dan atribusi Apache-2.0. Skrip ukur mencatat token keluaran per level pada ≥ 20 prompt tetap. | `account_memory.py`, `response_profile.py`, `prompt_modules.py`, `chat-section.tsx`, `scripts/manual/` *(skrip ukur)*, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `docs/PROVENANCE.md` | Angka ukur ditulis di PR. **Hemat < 10% terhadap Brief = PR ditutup tanpa merge** | `test_style_eval.py`, `test_quality_gate.py` | S-h |

Mockup: Settings › Chat; Settings › Coding agents (kartu Coding rules). Titik berhenti: pemilik melihat angka ukur 22.3-c sebelum merge.

### 22.4 Remote: izin per perangkat dan push 🔒

Audit: `securitymaxxing:diff` + `securitymaxxing:api`.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.4-0 | **ADR + spike, BERHENTI.** Web Push dari backend (kunci VAPID di `secret_store`, tabel `push_subscriptions` terikat `remote_devices.id`), isi notifikasi (judul umum dan jumlah saja), pustaka, PWA minimal tanpa cache data, perilaku iOS/Android. Spike dijalankan pemilik di HP-nya. | `docs/ARCHITECTURE.md`, `scripts/manual/spike_web_push.py` *(tidak dikirim)* | Pemilik menyetujui ADR dan dependensinya, atau memutuskan 22.4-b/-c dibatalkan | — | S-h |
| 22.4-a | **Izin per perangkat.** Kolom `remote_devices.can_approve` (migrasi; baris lama `1`). Pengaturan `new_devices_can_approve` (bawaan nyala) menentukan nilai perangkat baru. Gerbang menolak `POST /api/chat/(ask-user-response\|action-response)` dan `POST /api/tasks/{id}/stop` dari perangkat tanpa izin (403 `device_read_only`). Baris perangkat sesuai mockup; Revoke pindah ke menu ⋯ dengan `ConfirmDialog`. Halaman remote menampilkan keadaan view-only. | `store/remote.py`, `remote_access.py`, migrasi *(baru)*, `components/settings/remote-section.tsx`, halaman remote | Perangkat view-only bisa membaca dan mengirim pesan, tidak bisa menyetujui; izin hanya bisa diubah dari desktop | `test_remote_access.py`: matriks rute × izin, perangkat tidak bisa mengubah izinnya sendiri; `test_migration_upgrade.py`; Vitest; uji Electron | S-h |
| 22.4-b | **Backend push** (bila ADR disetujui). `POST/DELETE /api/remote/push-subscription` dari perangkat berpasangan; pengirim menempel pada `notifier` untuk `waiting` dan `done` latar dengan `dedupe_key`; langganan mati dihapus; perangkat dicabut = langganan dihapus. | `push_web.py` *(baru)*, `notifier.py`, `routers/remote.py`, `store/remote.py`, migrasi *(baru)* | Kartu menunggu memicu satu push per perangkat; payload tanpa isi tool | Layanan push palsu: kirim, dedupe saat restart, 410, perangkat dicabut, payload hanya field yang diizinkan | S-h |
| 22.4-c | **PWA + UI.** Manifest, service worker yang hanya menangani `push` dan `notificationclick`, kartu notifikasi di halaman remote (belum nyala, nyala, diblokir, iPhone belum dipasang), lencana Notifications di baris perangkat. | `apps/ui/public/` *(baru)*, halaman remote, `remote-section.tsx`, `remote_access.py` (CSP) | Uji pemilik di HP: pasang, terima push, ketuk membuka percakapan | Vitest; `test_remote_access.py` (CSP); uji perangkat nyata oleh pemilik | S-h |

Mockup: Settings › Remote; tab Web-remote (HP). Titik berhenti: ADR 22.4-0; tinjauan keamanan pemilik sebelum merge 22.4-b; uji perangkat nyata sebelum rilis.

### 22.5 (digantikan Fase 23)

Isi lama (Claude tanpa token tersimpan, adapter `codex exec`) dipindah dan diperluas ke Fase 23 (K-22): penghapusan token ke 23-g, Codex ke 23-e lewat `codex app-server`, ADR ke 23-0.

### 22.6 Butir kecil dari inventaris

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.6-a 🔒 | **Cek advisori paket (M-38).** Sebelum server MCP `npx`/`uvx` atau item katalog berpaket dipasang, tanya OSV untuk `paket@versi` yang sudah dipin. `MAL-` menolak; advisori lain tampil di kartu izin; OSV tidak terjangkau = lanjut dengan keterangan "Not checked" (K-13). Hanya nama, versi, ekosistem yang dikirim. Hasil di-cache per `paket@versi`. Selalu tercatat di `audit_log`. | `osv_check.py` *(baru)*, `mcp_pin.py`, `plugin_store.py`, `url_fetch.py`, kartu izin pasang | Empat keadaan mockup muncul; tidak ada panggilan jaringan untuk server tanpa `npx`/`uvx` | Transport palsu: bersih, `MAL-`, advisori biasa, batas waktu, rusak, raksasa; `test_logging_privacy.py`. Audit `securitymaxxing:deps` + `diff` | S-h |
| 22.6-b 🔒 | **Henti darurat (M-80).** Pengaturan `automation_paused`. Saat nyala: jadwal jatuh tempo tidak jalan dan mengikuti `catch_up` setelah dilanjutkan; proactive dan belajar latar diam; webhook menjawab 503 `paused`; Telegram dan WhatsApp menjawab "Works is paused. Send /resume to continue."; **email tidak dibalas otomatis** dan diproses setelah dilanjutkan. `/pause` dan `/resume` hanya dari pengirim di allowlist. Sakelar di puncak pane Automations dan butir bercentang di menu tray. | `store/app_settings.py`, `scheduler.py`, `proactive.py`, `webhooks.py`, `learning_turn.py`, `telegram_gateway.py`, `whatsapp_gateway.py`, `email_gateway.py`, `routers/ui_settings.py`, `apps/desktop/src/main.mjs`, `apps/desktop/src/app-commands.json`, `components/settings/automations-section.tsx` | Jeda dan lanjut tanpa restart; tugas berjalan tidak terpengaruh; keadaan sama di Settings, tray, dan kanal | `test_scheduler*.py`, test webhook, test gateway (pengirim tak dikenal diabaikan), Vitest; uji Electron termasuk tray. Audit `securitymaxxing:diff` | S-h |
| 22.6-c | **Health checks (M-82).** `GET /api/diagnostics` menjalankan pemeriksaan hanya-baca: kunci provider (lewat `probe`), rute peran, Docker, Tailscale serve, kanal, pin MCP, `PRAGMA quick_check` pada sambungan baca, umur cadangan, ruang disk. Hasil `{id, status, code, data}`; teks dibuat klien. Kartu "Health checks" di pane Diagnostics: belum dijalankan, berjalan, hasil terurut gagal dulu, tautan ke pane terkait. Tanpa perbaikan otomatis. Rute tidak masuk daftar putih remote. | `diagnostics.py` *(baru)*, `routers/health.py`, `components/settings/diagnostics-section.tsx` | Tiap pemeriksaan punya batas waktu sendiri; satu yang macet tidak menahan yang lain; tidak ada rahasia di respons | Test per pemeriksaan (ok, warn, fail, batas waktu); `test_route_inventory.py`; `diagnostics-section.test.tsx`; uji Electron | S-m |
| 22.6-d | **Batas belanja ditegakkan (M-102).** Membaca tabel biaya 14c-3 (KI-2). `max_usd_per_month` berakibat: notifikasi satu kali pada 80% dan 100% (per bulan); pada 100% jadwal, proactive, webhook, dan tugas latar tidak memulai giliran (`budget_exceeded`); chat yang diketik tetap jalan. Banner di atas composer dengan "Raise limit…" yang membuka Usage & budget. Teks pane Usage dan keterangan baris "Per month" sesuai mockup. Komentar "belum ditegakkan" dihapus. Angka kompresi 15.10 tampil untuk keputusan K-10. | `budget_guard.py` *(baru)*, `routers/budget.py`, `scheduler.py`, `proactive.py`, `webhooks.py`, `background.py`, `notifier.py`, `components/settings/usage-section.tsx`, dock chat (`ChatDock`) | Menaikkan atau mengosongkan batas langsung memulihkan; banner mengikuti K1 (maksimal satu strip di dock) | Test `budget_guard` (di bawah, tepat, di atas; pergantian bulan UTC; `null` dan 0; notifikasi tidak berulang); test tiap pemicu; Vitest; uji Electron | S-h |
| 22.6-e | **Web search cadangan (M-30).** Brave Search API di belakang antarmuka yang sama; dipakai hanya bila Tavily gagal karena kuota, kunci, atau batas waktu. Kunci di `secret_store`, baris "Brave Search" di API keys dengan pemeriksaan kunci. Baris aktivitas menyebut penyedia saat cadangan dipakai. Syarat layanan dan harga Brave dibaca saat irisan dimulai dan ditulis di PR. | `tools_web_search.py`, `routers/secrets.py`, `components/settings/keys-section.tsx`, `lib/tool-descriptions.ts` | Dengan kunci Tavily dikosongkan, `web_search` tetap menjawab; bentuk hasil ke model tidak berubah | Transport palsu: Tavily 429 → cadangan; keduanya gagal → galat jelas; hasil bernormal sama | S-m |
| 22.6-f | **Skill riset mendalam (M-45).** Satu skill tulisan sendiri: pecah pertanyaan, cari dan baca dengan `web_search`/`web_extract`, tiap temuan membawa sumber, bagian "belum terjawab" eksplisit, jumlah pencarian berbatas, memakai subagen bila tersedia. | skill baru di jalur skill bawaan (dipastikan di audit mini) | Lulus gerbang katalog; contoh jawaban memuat sumber per temuan | Gerbang `catalog_verify`; satu kasus `uji-kapabilitas.md` oleh pemilik | S-m |

Mockup: Settings › Automations, Usage & budget, Diagnostics, Models & keys (API keys); tab Chat (banner, cek advisori, web search cadangan); tab Tray dan notifikasi; tab Telegram / WhatsApp. Titik berhenti: 22.6-a dan 22.6-b ditinjau pemilik sebelum merge.

### Fase 23 Mesin CLI di chat (1.14.0) 🔒

Rancangan dan keputusan: [adr-cli-di-chat.md](adr-cli-di-chat.md). Mockup: tab "CLI di chat" di `mockup-fase-22.html`. Audit fase: `code-review` + `securitymaxxing:diff` + `injection` + `llm` + `authz`. Semua irisan memakai `cli_engine/` *(baru)* di `services/agent`; nama modul di bawah adalah usulan dan dipastikan di 23-0.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 23-0 | **ADR + spike, BERHENTI.** Membaca ulang kebijakan Anthropic dan OpenAI pada hari itu (kutip dengan tanggal). Spike tidak dikirim: `claude -p --input-format stream-json --output-format stream-json --verbose --mcp-config … --permission-prompt-tool …` dan `codex app-server` (`initialize` → `thread/start` → `turn/start`) dengan server MCP palsu. Menjawab lima butir "Belum terverifikasi" di ADR, termasuk resume lintas folder dan **autentikasi penilai supervisor tanpa token tersimpan**. Menetapkan versi minimum kedua CLI. | `docs/design/adr-cli-di-chat.md`, `scripts/manual/spike_cli_engine.py` *(tidak dikirim)* | Pemilik menyetujui ADR yang diperbarui | Rekaman event spike disimpan sebagai fixture untuk 23-a dan 23-e | S-h |
| 23-a0 | **Kerangka mesin netral vendor (K-24).** `cli_engine/base.py` (`AgentEngine`, `EngineSession`, `EngineCapabilities`), `events.py` (skema event bersama → K12), `registry.py` + `GET /api/engines`, `session_manager.py`, `auth_env.py`, `transport/`, dan himpunan test kontrak dengan `FakeEngine`. Belum ada mesin nyata; belum ada UI. Bentuk mengikuti [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md). | `cli_engine/` *(baru)*, `routers/engines.py` *(baru)* | `FakeEngine` lulus test kontrak; enam invarian dokumen arsitektur punya test | test kontrak dengan biner palsu; invarian izin, token, mati bawaan | S-h |
| 23-a | **Adapter Claude Code + penerjemah event** (di atas kerangka 23-a0). Satu proses `claude` stream-json per percakapan aktif lewat `process_manager`; berhenti setelah diam, dilanjutkan dengan `--resume`. Event → `kind` activity stream K12 dan teks mengalir di `chat_pipeline`. Kolom percakapan baru: mesin, model CLI, id sesi CLI, folder kerja (migrasi). Lingkungan anak `executor.minimal_env` tanpa kunci Works dan tanpa token tersimpan; tool bawaan berkas/Bash dimatikan sampai 23-b. Di balik pengaturan mati bawaan. Stop memakai 14c-1; output mengalir memakai frame 14c-2; tiap giliran dicatat di tabel 14c-3 (biaya kosong); steer diantre ke giliran berikut (14c-6). | `cli_engine/session.py`, `cli_engine/claude.py`, `cli_engine/events.py` *(baru)*, `chat_pipeline/stream_response.py`, `process_manager.py`, migrasi *(baru)* | Percakapan dengan mesin Claude Code menjawab mengalir, aktivitas tampil sebagai baris K12, percakapan berlanjut setelah Works dimulai ulang | Fixture rekaman event → urutan `kind`; biner palsu: mulai, diam, resume, keluar galat, kuota habis (galat K9), proses yatim dibersihkan | S-h |
| 23-b 🔒 | **Izin satu pintu + mode.** Works MCP sesi (127.0.0.1, token acak per proses) dengan tool `approve`; `--permission-prompt-tool` menunjuknya, sehingga izin Bash/Edit/Write/WebFetch tampil sebagai kartu izin Works (K2) dan jawabannya kembali ke CLI. Mode Manual → `default`, Plan → `plan`, Auto → `acceptEdits`. Stop menghentikan giliran. | `cli_engine/permissions.py` *(baru)*, `mcp_serve.py`, `approval_policy.py`, kartu izin | Tidak ada tool bawaan CLI yang berjalan tanpa kartu di mode Manual; `bypassPermissions` tidak pernah dipakai | Biner palsu memanggil `approve`: allow once, allow for this chat, deny, kedaluwarsa; token sesi lain ditolak; matriks mode | S-h |
| 23-c 🔒 | **Semua tool Works lewat MCP (K-20).** Works MCP sesi memberi tool dari `tool_registry` ke CLI. Tiap panggilan masuk jalur eksekusi tool Works yang sama dengan chat biasa (`approval_policy`, mode kerja, `audit_log`, penyamaran rahasia, `untrusted`). Tool yang di Works terkunci untuk subagen tetap terkunci. | `cli_engine/works_mcp.py` *(baru)*, `mcp_serve.py`, `tool_registry.py` | Setiap tool tulis Works yang dipanggil CLI memunculkan kartu izin yang sama dengan chat biasa | Test matriks: semua tool tulis butuh izin; tool hanya-baca jalan; keluaran ditandai `untrusted`; rahasia tersamar; token salah ditolak | S-h |
| 23-d | **UI: pemilih model dan folder.** Grup "Claude Code" dan "Codex" di pemilih model composer (sesuai foto pemilik), tampil bila CLI terpasang dan masuk; model Codex dari `model/list`, model Claude dari alias resmi. Pemilih folder di composer dari daftar Access; ganti folder di tengah sesi = mulai ulang proses dengan resume. Catatan satu kali "Some Works features are not used with Claude Code". Keadaan: belum terpasang, belum masuk, kuota habis. | `components/model-picker.tsx`, composer, rute folder per percakapan, `components/settings/external-agents-section.tsx` (status CLI), `apple-design.md` §11 | Semua keadaan mockup tab "CLI di chat" ada; teks dibuat klien | Vitest pemilih model dan folder; test rute; uji Electron terang dan gelap, 720/1280/1920 | S-h |
| 23-e 🔒 | **Adapter Codex app-server.** JSON-RPC stdio: `initialize`, `thread/start`/`resume`/`fork`, `turn/start`/`steer`/`interrupt`, `model/list`; permintaan approval → kartu Works; event `item/*` → K12. Login ChatGPT milik CLI (K-5). | `cli_engine/codex.py` *(baru)*, `cli_engine/events.py` | Percakapan dengan mesin Codex setara 23-a sampai 23-c | Fixture rekaman 23-0; biner palsu: approval, interrupt, steer, keluar galat | S-h |
| 23-f 🔒 | **Otomasi dan kanal lewat CLI (K-23).** Jadwal, webhook, Telegram, WhatsApp, email boleh memilih mesin CLI, **mati bawaan per jadwal dan per kanal**; batas jumlah run CLI otomatis per hari; henti darurat 22.6-b ikut menghentikan; tanpa folder kecuali dipilih di jadwal. Progres kanal memakai gelembung 14c-7. | `scheduler.py`, `webhooks.py`, `telegram_gateway.py`, `whatsapp_gateway.py`, `email_gateway.py`, `components/settings/automations-section.tsx`, `remote-section.tsx` | Jadwal dengan mesin CLI jalan bila dinyalakan, berhenti saat batas harian atau jeda | Test pemicu × (mati bawaan, nyala, batas harian, jeda); test pengirim kanal tak dikenal tetap diabaikan | S-h |
| 23-g 🔒 | **`coding_agent` memakai mesin baru; token lama dihapus (K-4).** `coding_agent` menjalankan sesi CLI di worktree lewat `cli_engine`, bukan `claude -p` satu-tembak. Rahasia `claude_code_oauth_token` dihapus lewat "Remove token…" (`ConfirmDialog`). Penilai supervisor mengikuti ADR 23-0. | `external_agents.py`, `tools_coding_agent.py`, `supervisor/judge_runner.py`, `routers/external_agents.py`, `external-agents-section.tsx` | Tidak ada token langganan di `secrets`; `coding_agent` dan penilai tetap jalan | `test_external_agents.py`, `test_coding_agent.py`, `test_supervisor_judge.py` | S-h |
| 23-h | **Audit fase + dokumen.** `tools-and-permissions.md`, `security-model.md`, kasus `uji-kapabilitas.md`; uji live pemilik dengan kedua CLI. | dokumen | Kasus live lulus oleh pemilik | — | S-h |

Titik berhenti: ADR 23-0; tinjauan keamanan pemilik sebelum merge 23-b, 23-c, 23-f; uji live pemilik sebelum rilis 1.14.0. Answer length, Terse, dan Coding rules (22.3) diteruskan ke CLI lewat `--append-system-prompt` di 23-a (Codex sesuai temuan 23-0).

## 6. Yang masih menunggu pemilik

| Kapan | Apa |
|---|---|
| 22.6-d | K-10: angka kompresi 15.10 ditampilkan saat pane Usage dirombak; pemilik memilih `on`/`off` |
| GC3 | Skema tabel biaya 14c-3 |
| Saat U-panes-b | Penyebab peringatan "risky tool mix" pada profil bawaan Researcher |
| G1 | Persetujuan ADR 22.2-e0 (katalog model) |
| G2 | Tinjauan salah positif 22.1-b; tabel verifikasi preset 22.2-a |
| G3 | Angka ukur 22.3-c (gerbang 10%) |
| G5 | ADR 22.4-0 beserta spike di HP |
| G7–G8 | Tinjauan keamanan 22.4-b; uji HP 22.4-c |
| G9 | ADR 23-0 (termasuk autentikasi penilai) |
| G11–G15 | Tinjauan keamanan 23-b, 23-c, 23-f; uji live kedua CLI 23-h |
| Tiap PR | Izin merge |

## 7. Risiko yang diterima dan asumsi

- **K-2:** teks dari server MCP dan dari keluaran `coding_agent` masih bisa tersimpan otomatis sebagai memori. Temuan S2 tertutup sebagian.
- **K-5:** pemakaian paket ChatGPT lewat Codex CLI untuk alur terprogram berisiko kebijakan lebih tinggi daripada kunci API.
- **K-6, K-7:** teks pihak ketiga dikunci pada SHA; pembaruan hulu tidak diikuti otomatis.
- **K-19:** dua sumber data pihak ketiga; syarat pakainya belum diverifikasi (tugas ADR 22.2-e0).
- **K-20:** tool tulis Works bisa dipicu CLI, termasuk dari isi web yang dibaca CLI; pagarnya hanya kartu izin Works dan penandaan `untrusted`.
- **K-23:** CLI dalam jadwal dan kanal paling jauh dari "ordinary, individual usage" Anthropic dan dari saran OpenAI untuk otomasi; kuota bisa habis tanpa disadari dan akun bisa dibatasi penyedia.
- **KT-9:** jawaban chat tetap satu elemen tombol; tautan di dalam tombol dan pembaca layar membacakan seluruh jawaban (audit C-04) tetap ada.
- **KT-4:** S-01 (keparahan tinggi) hanya tertutup sebagian: di jendela sempit pane aktif kini terlihat, tetapi kolom cari dan label grup Settings tetap tersembunyi.
- **Audit UI** tidak diuji di Electron nyata dan tanpa tangkapan layar yang andal; D-01 (`Ctrl+W`) dan pane khusus desktop baru terverifikasi di U-menu dan U-desktop-panes.
- **K-22:** token Claude bersama (temuan S3) baru dihapus di 23-g (1.14.0), bukan di 1.13.0 seperti rencana 22.5 sebelumnya.
- **Belum terverifikasi:** cara penilai supervisor mengautentikasi tanpa token tersimpan (23-0); lima butir di ADR CLI (23-0); harga dan paket Brave Search (22.6-e); `base_url` tiap preset (22.2-a); dukungan push di HP pemilik (22.4-0).
- **Asumsi saya, bukan keputusan pemilik:** email tidak dibalas otomatis saat dijeda (22.6-b), untuk menghindari balasan berantai. Bila pemilik ingin lain, ubah sebelum 22.6-b dimulai.
- Nama berkas diambil sebelum 14c; audit mini tiap irisan memperbaikinya.

## 8. Cadangan (tidak dijadwalkan)

Dari audit UI: T-07 templat contoh Workflows (KT-16).

Dari Orca: adapter ACP generik dan agent vendor lain di atas kerangka 23-a0, masing-masing lewat daftar periksa di [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md).

Dari inventaris: M-07 tingkat penalaran per percakapan · M-26 rincian konteks · M-35 arsip skill tak terpakai · M-43 transkripsi berkas audio · M-53 skill disiplin kerja di katalog · M-73 melanjutkan percakapan desktop dari kanal · M-87 templat jadwal · M-91 Search Ctrl+K menjalankan perintah. Rincian di [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md).
