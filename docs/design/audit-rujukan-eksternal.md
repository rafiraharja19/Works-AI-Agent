# Audit Works dan enam repo rujukan

Tanggal: 2026-11-17. Works di `main` setelah rilis 1.10.0 (HEAD `477c0327`). Pekerjaan baca-saja; tidak ada kode Works yang diubah. Rencana tindak lanjut: [rencana-adopsi-rujukan.md](rencana-adopsi-rujukan.md). Rencana pelaksanaan audit ini: [rencana-audit-rujukan-eksternal.md](rencana-audit-rujukan-eksternal.md).

## Ringkasan

**Lima temuan Works terpenting**
1. Tabel fase PLAN menulis Fase 15 "Belum", padahal semua sub-fase 15 selesai; `parity.md` ikut basi (A.6 S1).
2. Memori belajar sendiri sudah ada dan menyimpan otomatis, tetapi tidak memeriksa asal isi; giliran yang memakai web tetap ditinjau (A.6 S2).
3. Menambah provider butuh empat langkah manual dan mengetik `secret:nama` serta ID model; tidak ada preset atau katalog (A.1).
4. `coding_agent` hanya Claude Code, dan Works menyimpan token langganannya; kebijakan Anthropic melarang pengembang menyimpan token untuk pengguna lain (A.5, B.4).
5. Web-remote aman tetapi tanpa notifikasi push; tanpa Telegram, HP tidak tahu ada kartu menunggu (A.4).

**Rekomendasi per keinginan**
1. Hermes (memori, tool/skill/plugin): **sebagian besar tolak**, Works sudah setara atau lebih ketat. Adaptasi tiga hal kecil: gerbang asal isi, pola anti-racun, mode tinjau dulu.
2. OpenClaw (jarak jauh): **adaptasi** Web Push + PWA (lewat ADR) dan izin dua tingkat per perangkat. Tolak aplikasi asli, node, kanal tambahan.
3. Opencode (provider): **adopsi** preset provider, alur satu langkah, uji kunci umum, daftar model dari `/models`. Tolak adapter baru dan login langganan.
4. Orca (orkestrator): **adaptasi** cara autentikasi CLI dan tambah Codex, keduanya butuh keputusan pemilik. Tunda adu hasil. Tolak PTY/ACP.
5. Ponytail: **adaptasi** sebagai blok aturan koding tulisan sendiri (mati/lite/full/ultra), hanya untuk tugas koding. Hemat untuk Works belum terbukti.
6. Caveman: **adaptasi** kontrol "Answer length" di atas preferensi yang sudah ada; gaya caveman **ditunda** (hemat tambahan 3% menurut penulisnya); Engine **ditolak**.

## Cara membaca
- **Fakta** selalu membawa bukti `path:baris`. Path Works relatif terhadap akar repo; path repo luar diawali nama reponya.
- **Penilaian** ditandai dengan kata "Penilaian:".
- Nomor baris Works berlaku pada HEAD `477c0327`.

## Status analisis lama

| Dokumen | Status terhadap kode sekarang |
|---|---|
| `docs/design/parity.md` | **Basi.** Semua baris 1–16 bertanda ❌/🟡 sudah dikerjakan: §8 PLAN mencatat 15.1–15.13 ☑ (`docs/PLAN.md:952-969`). Hanya baris 17 (Fase 17) dan daftar "tidak dikejar" yang masih berlaku. |
| `docs/PLAN.md` tabel fase | **Tidak konsisten.** Baris Fase 15 berbunyi "Belum" (`docs/PLAN.md:40`), padahal tabel §8 mencatat semua sub-fase 15 selesai dan rilis 1.3.0–1.5.0 terbit (`docs/PLAN.md:952-969`). |
| `docs/design/analisis-celah-hermes.md` | **Masih berlaku** untuk tool (kesimpulan: tidak ada celah tool yang memaksa tool buatan). Tidak membahas memori; itu baru di laporan ini (B.1). |
| `docs/design/audit-orca.md` | **Sebagian basi.** §3.2 baris "menjalankan agent CLI pihak ketiga ❌" tidak lagi benar: `coding_agent` ada (`services/agent/external_agents.py:30-47`). Feed aktivitas (4.1 butir 1) sudah ada (15.11). Usul PWA + push (4.1 butir 2) masih terbuka. |
| `docs/design/audit-orca-lanjutan.md` | T1 (junction `search_files`) **sudah diperbaiki** (`services/agent/tools_local.py:532-539`). B5 (registri tool) **sudah ada** (`services/agent/tool_registry.py:1-13`). B1 (delegasi agent eksternal) **sudah ada untuk Claude Code saja**. B3 (PWA + Web Push) **belum ada** (pencarian `serviceWorker`, `push_subscriptions`, `webmanifest`, `VAPID` di `apps/` dan `services/` kosong). T4 (berkas besar) **memburuk**: `tools_local.py` 1.173 → 1.669 baris. |
| `docs/design/katalog-kurasi.md` | **Masih berlaku.** Kebijakan lisensi §2 dipakai di Bagian B dan C laporan ini. |
| `services/agent/docs/providers.md` | **Basi sebagian.** Masih menulis adapter OpenAI-compat dan Anthropic "belum dipanggil oleh pipeline", sedangkan `provider_router._build` membangun ketiganya (`services/agent/provider_router.py:516-537`). |

---

# Bagian A: Audit Works

## A.1 Provider model

**Fakta.**
- Tiga jenis provider: `gemini`, `openai_compat`, `anthropic` (`services/agent/provider_admin.py:23`). Adapter dibangun per jenis di `services/agent/provider_router.py:516-537`. Provider bawaan `gemini` tidak bisa dihapus dan jenisnya tidak bisa diganti (`provider_admin.py:89-90`, `:129-130`); ia satu-satunya yang diisi migrasi (`services/agent/store/migrations/0002_providers.sql:46`).
- Provider adalah data: tabel `providers`, `provider_models`, `role_routes` (`provider_admin.py:66-67`, `:175-176`, `:207-211`). Kunci tidak disimpan di baris provider, hanya referensi `env:NAMA` atau `secret:nama` (`provider_admin.py:17`), yang diurai `provider_router.resolve_secret` (`provider_router.py:26-37`).
- Rahasia: nilai dienkripsi Fernet di tabel `secrets`; master key di Windows Credential Manager dengan target `Works/master-key` (`services/agent/secret_store.py:3`, `:27`, `:50-63`). API hanya mengembalikan `has_key`, tidak pernah nilai (`provider_admin.py:1`, `:46`).
- Pool kunci: sampai 7 kunci tambahan per provider, strategi `round_robin` atau `priority` (`provider_admin.py:98-111`; teks UI `apps/ui/src/components/settings/providers-section.tsx:94-106`).
- Alur menambah provider di Settings > Models & keys, semuanya manual:
  1. Simpan kunci dengan nama bebas di kartu API keys (`apps/ui/src/components/settings/keys-section.tsx:141`).
  2. Isi form provider: ID, Name, Type, Base URL, **Key reference** bertulis `secret:nama`, Extra keys, Key order, Daily request limit (`providers-section.tsx:73-113`).
  3. Tambah tiap model dengan tangan: Model ID, Provider, Name at the provider, Max output tokens, harga per juta token (`providers-section.tsx:264-281`).
  4. Susun rute peran (`provider_admin.py:214-225`, maksimal 8 model per peran `:22`).
- Uji kunci otomatis hanya untuk empat nama tetap: Gemini, Groq, Anthropic, Tavily (`services/agent/routers/secrets.py:65-69`, `:83-88`). Kunci lain dijawab "There is no automatic test for this secret" (`:89-90`).
- Tidak ada katalog model dan tidak ada preset provider: pencarian `preset|template` pada berkas Settings provider/kunci kosong; `model_registry.py` hanya memuat dua model Gemini (`services/agent/model_registry.py:23-24`).
- Kapabilitas yang masih terikat Gemini: embedding memori (`services/agent/agent_memory.py:39-42`), model bawaan pembelajaran, ekstraksi memori, subagen, dan judul (`learning.py:38`, `memory_extract.py:22`, `subagents.py:37`, `chat_pipeline/helpers.py:172`). 19 modul non-test mengimpor `gemini_client` langsung.

**Penilaian.** Lapisan datanya sudah netral dan cukup untuk hampir semua provider (apa pun yang berbicara Chat Completions masuk lewat `openai_compat`). Yang kurang adalah pengalaman memasang: empat langkah manual, istilah "Key reference", dan pengetikan ID model. Ini celah UI dan data katalog, bukan celah arsitektur.

## A.2 Memori

**Fakta.**
- Empat jenis memori (`fact`, `episode`, `procedure`, `preference`) dan tiga sumber (`agent`, `user`, `extraction`) (`services/agent/agent_memory.py:24-25`). Penyimpanan SQLite + FTS5 + vektor `sqlite-vec` 768 dimensi, pencarian hibrida dengan reciprocal rank fusion (`agent_memory.py:1-8`, `:27-29`).
- Baca: `recall_block` menyisipkan paling banyak 3 memori (1.500 karakter) yang berbagi ≥ 2 kata bermakna atau lolos ambang jarak vektor 0,5, dengan label "DATA TIDAK TEPERCAYA" (`agent_memory.py:253`, `:307-310`, `:325-372`).
- Tulis, empat jalur:
  1. Tool `memory_save` oleh agent, dan `about_me_update` (`services/agent/personal.py:23`, `:80`).
  2. **Pembelajaran otomatis setelah giliran** (`services/agent/learning.py:1-13`): menyala bawaan sejak 1.9.0, dipicu `correction`, `recovered`, `failure`, `multi_step`, `success`, `habit` (`learning.py:144`), dan pada mode `agresif` tiap 8 giliran (`learning.py:93-94`, `:153`). Model peran `light` mengusulkan ≤ 2 memori dan ≤ 1 calon skill. Memori yang lolos **disimpan otomatis** (`learning.py:360-389`); calon skill hanya masuk antrean supervisor (`learning.py:10-12`).
  3. Ekstraksi memori pasca-tugas, mati bawaan (`services/agent/memory_extract.py:1-4`), juga dipakai untuk flush sebelum kompaksi (`memory_extract.py:25`, `:81-96`).
  4. Preferensi akun dari kalimat pengguna, berbasis regex, termasuk `response_length: brief|standard|detailed` (`services/agent/account_memory.py:120`, `:181-182`).
- Pengaman tulis otomatis: penyamaran rahasia, pemindai injeksi berbasis regex (7 pola, `services/agent/injection_scan.py:12-20`), hash duplikat, dan pada mode agresif penggabungan parafrase Jaccard ≥ 0,6 (`learning.py:362-379`, `agent_memory.py:127-135`). Tiap simpan otomatis tercatat di `audit_log` dan bisa dibatalkan dari UI (`learning.py:381-388`, `:10-11`).
- Syarat giliran: hanya giliran pemilik, bukan incognito, bukan side chat, jawaban tersimpan (`services/agent/learning_turn.py:33-35`); percakapan yang membaca browser harian dikecualikan (`learning.py:321-323`, `memory_extract.py:56-61`).
- Pemeliharaan: curator mingguan menandai `stale` (14 hari) dan `archived` (30 hari) untuk memori buatan agent berpenting < 5, mempromosikan yang sering dipakai, mengusulkan gabung duplikat (≥ 70% kata sama) yang baru terjadi setelah disetujui, dan menyimpan snapshot tiap putaran sehingga bisa dibatalkan (`services/agent/memory_curator.py:1-13`, `:28-37`).
- Kuota pembelajaran bawaan tanpa batas (`services/agent/learning_quota.py:17-18`).

**Penilaian.** Works sudah punya memori yang belajar sendiri, dengan curator dan riwayat yang bisa dibatalkan. Kelemahan nyata ada di A.6 butir S2 (asal isi memori tidak diperiksa secara struktural).

## A.3 Tool, skill, plugin, MCP

**Fakta.**
- Registri tool tunggal dengan empat peran (`selectable`, `locked`, `unlisted`, `reserved`), dijaga `test_tool_inventory` (`services/agent/tool_registry.py:1-13`).
- Izin: `approval_policy.evaluate` (`services/agent/approval_policy.py:398`) setelah `restrictions` (`:383`); aturan regex hanya untuk `run_shell`, `file`, `mcp_call` (`:23`). Mode Manual/Plan/Auto per percakapan (`services/agent/work_mode.py:22-26`).
- Skill: format agentskills.io; maksimal 40 skill tercantum di prompt (`services/agent/skills_store.py:33`), sisanya lewat `find_skill`. Skill buatan agent melewati supervisor (`services/agent/supervisor/pipeline.py`, `gates.py`, `judge_runner.py`).
- Tool buatan agent: `create_tool`, `update_tool`, `delete_tool` lewat antrean yang sama (`services/agent/tool_authoring.py:48-67`).
- MCP: pin perintah + versi persis dan hash daftar tool (`services/agent/mcp_pin.py:60-88`); rahasia per server (`mcp_secrets.py`); OAuth (`mcp_oauth.py`); Works sendiri sebagai server MCP baca-saja (`mcp_serve.py`).
- Plugin: paket berisi skill, `.mcp.json`, commands, hooks; batas 600 berkas, 20 MB, 30 skill, 10 server (`services/agent/plugin_store.py:42-45`); `stage` lalu `approve` (`:235`, `:335`). Kode plugin tidak berjalan di proses agent.
- Katalog terkurasi: `services/agent/catalog/curated.json` (20 item berpin `commit_sha`), ditambah folder manifes pemilik dan daftar bertanda tangan Ed25519; gerbang verifikasi mesin di `services/agent/catalog_verify.py:132-243`.
- Hook pre/post tool: `services/agent/tool_hooks.py` (mati bawaan menurut `docs/PLAN.md:655`).

**Penilaian.** Area ini sudah diaudit dua kali (`docs/design/audit-ekosistem.md`, `audit-ekosistem-2.md`) dan tidak diulang di sini. Dibanding rujukan, Works lebih ketat (lihat B.1 dan C.1).

## A.4 Akses jarak jauh

**Fakta.**
- Tujuh kanal dikenal: `desktop`, `web-remote`, `telegram`, `scheduler`, `webhook`, `email`, `whatsapp` (`services/agent/channels.py:23-30`).
- **Web-remote:** listener kedua di `127.0.0.1:8765` (`services/agent/remote_server.py:1-5`, `:24`), dipublikasikan pemilik lewat `tailscale serve`. Permintaan Funnel ditolak, Host harus nama tailnet, semua `/api/*` butuh token perangkat, dan hanya rute di daftar putih yang diteruskan (`services/agent/remote_access.py:1-14`, `:37-59`). Daftar putih memuat chat, tugas, notifikasi, baca memori/skill/model; tidak memuat Settings, rahasia, folder, MCP, backup, katalog.
- **Pairing perangkat:** kode sekali pakai `token_urlsafe(24)` berlaku 300 detik, disimpan sebagai hash SHA-256; token perangkat `token_urlsafe(32)` berlaku 30 hari, disimpan sebagai hash, bisa dicabut, maksimal 20 perangkat (`services/agent/store/remote.py:22-24`, `:199-208`, `:238-259`, `:272`).
- **Telegram:** long polling, allowlist ID (`store/remote.py:192`), persetujuan lewat tombol inline, Auto hanya lewat konfirmasi tombol (`work_mode.py:26`).
- **WhatsApp:** sidecar `neonize` terpisah, hanya DM, 30 pesan per jam, persetujuan lewat balasan angka 1–4 yang berlaku 120 detik, sesi tersegel (`services/agent/whatsapp_gateway.py:36-49`).
- **Email:** Gmail API, polling 60 detik, 20 surat per pengirim per jam, hanya menerima hasil autentikasi dari `mx.google.com`, pairing dengan kode, persetujuan tidak bisa dijawab lewat email (`services/agent/email_gateway.py:35-46`).
- Kanal jauh tidak pernah Auto kecuali Telegram (`work_mode.py:25-26`).
- Tidak ada PWA, service worker, atau Web Push (pencarian kosong, lihat tabel status).

**Penilaian.** Model keamanannya lengkap dan teruji. Yang tidak ada: notifikasi push ke HP di luar Telegram/WhatsApp, dan pengalaman "pasang ke layar utama".

## A.5 Orkestrasi

**Fakta.**
- Run Manager dengan `agent_tasks`/`agent_events` tahan restart (`docs/ARCHITECTURE.md:50`).
- Batas bersamaan: tugas latar 3 (`services/agent/background.py:31`), workflow 2 dan 20 langkah (`workflows.py:37`, `:42`), job terjadwal 2 (`scheduler.py:37`), proses shell 4 dan agent eksternal 1 (`process_manager.py:30-31`), worktree 8 (`worktrees.py:27`), tujuan 100 langkah (`goal.py:28`).
- **CLI eksternal:** ya, tetapi hanya Claude Code. `AGENTS = ("claude",)` (`services/agent/external_agents.py:30-31`). Dijalankan `claude -p` di worktree terpisah, token langganan `CLAUDE_CODE_OAUTH_TOKEN` dari `secret_store` disuntik hanya ke proses anak dengan lingkungan minimal, prompt lewat stdin, alat dibatasi `Read,Grep,Glob,Edit,Write,Bash`, web dan MCP dimatikan, anggaran bawaan 2 USD (maks 20), batas 30 menit (`external_agents.py:1-13`, `:32-41`). Berkas agent di repo (`.claude/settings.json`, `.mcp.json`, `CLAUDE.md`, dst.) diperiksa (`:44`). Galat login dan batas langganan dikenali dari teks (`:45-47`).
- Token itu **satu token bersama** dengan penilai supervisor (`external_agents.py:4`).
- Codex CLI tidak didukung: `docs/PLAN.md:722` menulis "Codex tidak direncanakan kecuali diminta".
- Adu hasil beberapa agent (15.12-g) dan ACP berada di luar cakupan (`docs/PLAN.md:727`, `:734`).

**Penilaian.** Works sudah bisa menitipkan tugas ke Claude Code. Ia belum "orkestrator ala Orca": satu agent eksternal pada satu waktu, satu vendor, tanpa tampilan banding.

## A.6 Kualitas umum

Diurutkan per keparahan. Temuan yang sudah tercatat di `audit-backend.md` dan `audit-ekosistem*.md` tidak diulang.

### Sedang

**S1. Tabel fase PLAN bertentangan dengan tabel statusnya.** `docs/PLAN.md:40` menulis Fase 15 "Belum"; `docs/PLAN.md:952-969` mencatat semuanya selesai. `parity.md` juga belum diperbarui. Dampak: sesi baru yang membaca tabel fase akan merencanakan ulang pekerjaan yang sudah ada (ini terjadi pada brief tugas ini, yang menyebut Fase 15 sebagai rujukan terbuka). PLAN menyatakan dirinya "satu-satunya sumber status" (`docs/PLAN.md:3`).

**S2. Simpan-otomatis memori tidak memeriksa asal isi secara struktural.** Prompt tinjauan memuat jawaban asisten (`services/agent/learning.py:219`), yang bisa berisi parafrase halaman web, berkas, atau surat. Pengamannya hanya instruksi ke model (`learning.py:212-217`) dan tujuh pola regex (`injection_scan.py:12-20`). Jalur pengecualian yang ada hanya untuk browser harian (`learning.py:321-323`); giliran yang memakai `web_search`, `web_extract`, MCP, atau lampiran tetap ditinjau, padahal jejak tool sudah tersedia di `trace` (`learning.py:210`). Memori yang tersimpan lalu disisipkan ke prompt giliran lain (`agent_memory.py:325-372`). Mitigasi yang sudah ada: label tidak tepercaya saat recall, audit, batal dari UI, curator. Penilaian: jalur racun memori lintas percakapan masih terbuka lebar untuk kalimat yang tidak cocok regex; menutupnya murah karena `trace` sudah ada.

**S3. Satu token langganan dipakai dua peran.** `claude_code_oauth_token` dipakai penilai supervisor dan `coding_agent` (`services/agent/external_agents.py:4`). Bash di dalam agent tidak dikurung (`external_agents.py:8-10`), jadi proses yang dijalankan agent di worktree dapat membaca variabel lingkungannya sendiri. Risiko ini tertulis di kartu dan dokumen; dicatat di sini karena keinginan 4 (lebih banyak CLI, lebih banyak run) memperbesar paparannya.

**S4. Modul tanpa test.** Tiga modul tidak punya `test_<nama>*.py` dan tidak diimpor test mana pun: `gmail_client.py`, `context_usage.py`, `pdf_worker.py` (pemeriksaan nama berkas dan impor di `services/agent/test_*.py`). `gmail_client.py` berada di jalur kanal jauh (surat masuk tidak tepercaya). Batasan: modul bisa saja teruji tidak langsung lewat modul pemanggilnya; itu tidak saya telusuri.

### Rendah

**R1. Berkas sangat besar.** `response_planner.py` 2.504 baris, `prompt_builder.py` 2.041, `tools_local.py` 1.669, `gemini_client.py` 1.448, `quality_gate.py` 1.270, `chat_pipeline/stream_response.py` 1.188. Folder `services/agent/` memuat 540 berkas `.py` di satu tingkat (termasuk test).

**R2. Sisa kode rollout satu-pengguna.** `rollout.py` masih membawa kohort `off`/`all` dan `model_registry.routing_mode()` jalur `legacy` (`services/agent/rollout.py:1-12`, `model_registry.py:172-178`, `router.py:365-374`). Docstring-nya sendiri menulis kohort per-user sudah dihapus. Penilaian: kandidat kode mati; perlu konfirmasi bahwa `AI_CANARY_MODE=off` tidak lagi dipakai sebagai rollback sebelum dihapus.

**R3. Pemindaian kemiripan linear.** `find_similar` memindai sampai 300 memori dengan Jaccard tiap simpan otomatis mode agresif (`agent_memory.py:127-135`), dan curator sampai 400 (`memory_curator.py:34`). Tidak bermasalah pada ukuran sekarang; dicatat karena keinginan 1 menambah volume memori.

**R4. Dokumen backend basi.** `services/agent/docs/providers.md` (lihat tabel status).

### Tidak ditemukan
Dalam batas audit ini saya tidak menemukan celah keamanan berat baru. Jalur yang saya periksa langsung: gerbang remote, pairing, penyimpanan rahasia, env proses agent eksternal, simpan-otomatis memori, `search_files`. Yang **tidak** saya periksa: kode UI di luar Settings provider/kunci, Electron main, sidecar WhatsApp, supervisor, dan seluruh `chat_pipeline`. Suite test tidak dijalankan (aturan uji bertahap ringan); status hijau diambil dari CI rilis 1.10.0, bukan dari pengukuran saya.

---

# Bagian B: Audit enam repo rujukan

Clone dangkal (`--depth 1`) ke `D:\VSCode\Works-rujukan\` pada 2026-11-17. Tidak ada skrip install, build, atau test repo luar yang dijalankan. Isi repo diperlakukan sebagai data. Tidak ditemukan teks yang mencoba memerintah pembaca otomatis pada berkas yang saya buka.

| Repo | SHA yang diaudit | Tanggal commit | Lisensi | Jumlah berkas |
|---|---|---|---|---|
| NousResearch/hermes-agent | `458a0046ad6ce75f6f7b2705f592b9c7a749fe14` | 2026-11-16 | MIT (Nous Research) | 26.196 |
| openclaw/openclaw | `53278c30303fd9609599a123160469724370cf26` | 2026-11-17 | MIT (OpenClaw Foundation) | 65.620 |
| anomalyco/opencode | `a0777f31820221419492a0324fa0fc4cb8e6e66a` | 2026-11-17 | MIT (opencode) | 11.512 |
| stablyai/orca | `37beab43271f7d5335fb593d747e1052682f0428` | 2026-11-16 | MIT (Lovecast Inc.) | 34.875 |
| DietrichGebert/ponytail | `96608e078b2d5ea607c5c3b8b5a54d1c1fba6846` | 2026-10-29 | MIT | 216 |
| JuliusBrussee/caveman | `9b243662ff98d392bc0a95b865a554583d71be75` | 2026-11-16 | Apache-2.0 sejak 3.0.0; bagian lama MIT (`caveman/LICENSING.md`) | 1.832 |

**Dampak lisensi.** MIT dan Apache-2.0 keduanya diizinkan kebijakan Works (`docs/design/katalog-kurasi.md` §2). Menyalin kode atau teks aturan mewajibkan teks lisensi di `THIRD_PARTY_NOTICES.md` dan catatan di `docs/PROVENANCE.md` (`docs/ARCHITECTURE.md:104`); Apache-2.0 juga mewajibkan `NOTICE` ikut dan perubahan ditandai. Menulis ulang berdasarkan ide tidak memicu kewajiban itu. Nama dan merek tidak ikut berlisensi (Caveman punya `TRADEMARKS.md`). Semua rekomendasi di Bagian C adalah tulis ulang, bukan salin, kecuali disebut lain.

**Batas kedalaman.** Empat repo besar tidak dibaca seluruhnya. Tiap klaim di bawah berasal dari berkas yang disebut. Yang tidak dibuka ditulis "tidak diperiksa" atau "tidak dibaca".

## B.1 Hermes Agent

**Memori (fakta).**
- Dua berkas kecil: `MEMORY.md` (catatan agent, batas 2.200 karakter) dan `USER.md` (profil pengguna, batas 1.375 karakter). Keduanya masuk prompt sistem sebagai **snapshot beku** saat sesi mulai; tulis di tengah sesi masuk disk tetapi tidak mengubah prompt, supaya cache prefiks utuh (`hermes-agent/tools/memory_tool.py:2-5`, `:56`).
- Satu tool `memory` dengan `add`/`patch`/`remove`; `replace` tidak lagi ditawarkan ke model (`tools/memory_tool.py:5`, `:165`).
- **Belajar sendiri:** setelah giliran, thread latar men-*fork* agent dengan snapshot percakapan dan bertanya apakah ada memori atau skill yang perlu disimpan; "writes go straight to the memory + skill stores" (`agent/background_review.py:1-6`). Pemicunya dua penghitung: giliran pengguna sejak tinjauan memori terakhir dan iterasi tool sejak tinjauan skill terakhir (`agent/review_signals.py:1-10`, `:33-40`). Tidak jalan untuk cron dan agent anak (`:43-50`).
- **Gerbang persetujuan tulis** ada tetapi **mati bawaan**: "`false` (default) writes freely; `true` never commits directly", lalu tulisannya ditaruh di `pending/` (`tools/write_approval.py:4-12`). Docstring yang sama mengakui tool berkas generik tidak melewati gerbang ini (`:8-9`).
- **Anti-racun:** pustaka pola bersama dengan tiga cakupan; cakupan `strict` hanya untuk tulis memori. 24 pola regex ditambah deteksi karakter tak terlihat; teks dipindai per potongan 65.536 karakter dengan tumpang tindih (`tools/threat_patterns.py:1-9`, `:17-26`, `:256-268`). Tulis memori yang cocok ditolak (`tools/memory_tool_store.py:29-32`).
- **Ringkas/hapus:** batas karakter memaksa agent memadatkan sendiri; berkas yang tidak bisa dibaca ulang tidak ditimpa dan dibuat cadangan (`tools/memory_tool_store.py:51-62`).
- **Curator** di Hermes mengurus **skill**, bukan memori: dipicu saat idle, 7 hari sekali, `stale` 14 hari, `archived` 30 hari, tidak pernah menghapus, konsolidasi oleh LLM opt-in (`agent/curator.py:1-7`, `:30-34`).

**Tool/skill/plugin (fakta).** Pemindai statis skill dengan tingkat kepercayaan per sumber (`tools/skills_guard.py:1-8`, `:26-30`). Folder `plugins/` (548 berkas) dan `plugin-catalog/` (2.383 berkas) **tidak diperiksa**. Inventaris tool sudah ada di `analisis-celah-hermes.md` dan tidak diulang.

**Penilaian.** Mekanisme belajar Hermes dan Works sama bentuknya (tinjauan latar setelah giliran, curator 7/14/30 hari). Perbedaannya: Hermes menulis memori **dan skill** langsung secara bawaan; Works menulis memori langsung tetapi skill selalu lewat supervisor dan persetujuan. Dua hal Hermes yang lebih baik: pola anti-racun lebih banyak (24 + karakter tak terlihat vs 7), dan snapshot beku yang ramah cache.

## B.2 OpenClaw

**Akses jarak jauh (fakta).**
- **Autentikasi gateway:** empat cara: `token`, `password`, identitas Tailscale, dan `trusted-proxy` (`openclaw/src/gateway/auth.ts:57-60`, `:141`, `:164`, `:184-197`). Mode proxy tepercaya dan token bersama saling meniadakan (`:197`).
- **Identitas perangkat:** tiap klien punya pasangan kunci Ed25519 dan menandatangani muatan; server memverifikasi tanda tangan (`src/infra/device-identity.ts:1`, `:15`, `:89`).
- **Pairing:** kode setup yang membawa alamat gateway dan token bootstrap, dengan profil akses terbatas atau penuh (`src/pairing/setup-code.ts:24`, `:29-34`); ada pencabutan dan pemangkasan perangkat (`src/gateway/device-revocation.ts`, `device-pairing-prune.ts`, tidak dibaca isinya).
- **Scope per perangkat:** sebelas scope operator, di antaranya `operator.read`, `operator.write`, `operator.approvals`, `operator.pairing`, `operator.admin` (`src/gateway/operator-scopes.ts:1-11`).
- **Persetujuan aksi:** manajer persetujuan eksekusi dengan batas waktu, keputusan `allow-once`/`allow-always`/`deny`, dan pemulihan setelah restart (`src/gateway/exec-approval-manager.ts:81-83`, `:707`).
- **Notifikasi persetujuan lewat Web Push** ke langganan browser yang masih punya akses, dengan kunci VAPID dibuat lokal dan jam tenang (`src/gateway/approval-web-push.ts:1-2`, `src/infra/push-web.ts:91-111`); juga push iOS (`src/gateway/exec-approval-ios-push.ts`, tidak dibaca).
- **Rate limit autentikasi** (`src/gateway/auth-rate-limit.ts`, tidak dibaca).

**Kapabilitas lain yang tidak dimiliki Works (fakta dari struktur; isi tidak dibaca kecuali disebut).** Aplikasi asli Android (910 berkas), iOS (695), macOS (836), Linux (169) di `apps/`; *node host* yang menjalankan perintah dan kendali komputer di perangkat lain (`src/node-host/computer-command.ts`, `desktop-stream-command.ts`); ±200 ekstensi di `extensions/` termasuk kanal Discord, Slack, Signal, iMessage, Matrix, MS Teams, LINE, SMS, Nostr; `talk` (mode suara), `canvas`, `meeting-bot`, `boards`.

**Penilaian.** Hampir semua "kapabilitas unggulan" itu sudah dicatat pemilik sebagai tidak dikejar (`docs/design/parity.md:30`: nodes HP, Canvas, Discord, dll.). Yang baru dan relevan untuk satu pengguna hanya tiga: Web Push untuk persetujuan, scope per perangkat, dan identitas perangkat berbasis kunci.

## B.3 Opencode

**Fakta.**
- **Abstraksi dua lapis.** Lapis *protokol* (±55 berkas di `opencode/packages/ai/src/protocols/`, mis. `openai-chat.ts`, `anthropic-messages.ts`, `gemini.ts`, `openai-compatible-chat.ts`) dan lapis *provider* yang tipis. Contoh: provider DeepSeek seluruhnya ±45 baris: id, `baseURL`, protokol `OpenAIChat`, nama variabel kunci `DEEPSEEK_API_KEY` (`packages/ai/src/providers/deepseek.ts:10-46`).
- **Jumlah.** 51 berkas di `packages/ai/src/providers/`; setelah berkas bantu (`index`, `settings`, `*-options`, `*-shared`) dan varian Vertex dikurangi, ±38 provider berbeda. Angka "berapa provider" bergantung cara menghitung; saya tidak memakai angka README.
- **Katalog model.** Snapshot models.dev dibundel (`packages/core/src/models-dev/snapshot.txt`, 8,2 MB) sebagai lantai saat boot, lalu diperbarui lewat jaringan (`packages/core/src/models-dev.ts:19`, `packages/server/src/workerd.ts:50`). Model yang tidak cocok skema dilewati, tidak menggagalkan katalog (`models-dev.ts:22-23`). Katalog memuat harga, kapabilitas, batas konteks.
- **Konfigurasi.** Provider di berkas konfigurasi bisa menambah nama, `env`, dan model; metode sambung bawaan "Manually enter API Key" atau variabel lingkungan (`packages/core/src/config/plugin/provider.ts:27-44`).
- **Onboarding.** `auth login`: pilih integrasi dari daftar berurutan prioritas → pilih metode → isi form → autentikasi (`packages/cli/src/commands/handlers/auth/login.ts:21-28`, `:44-58`). Kredensial disimpan di SQL (`packages/core/src/credential/sql.ts`, tidak dibaca).
- **Login langganan.** Ada metode OAuth "chatgpt-token-sharing" ke `auth.openai.com` dengan scope `chatgpt.tokens.use.direct` (`packages/core/src/plugin/provider/chatgpt.ts:22-31`), dan provider "Claude Agent" yang memuat `@anthropic-ai/claude-agent-sdk` dan menjalankan biner Claude Code pengguna (`packages/core/src/plugin/provider/claude-agent/claude/sdk.ts:8-17`, `query-options.ts:25`, `:62`).

**Penilaian.** Yang membuat Opencode ramah pemula bukan jumlah adapter, melainkan (a) daftar provider siap pilih, (b) katalog model sehingga tidak ada ID yang diketik, (c) satu alur "pilih → tempel kunci → selesai". Tiga adapter Works sudah menutup protokol yang dipakai sebagian besar daftar itu (kebanyakan provider Opencode memakai protokol OpenAI Chat).

## B.4 Orca

**Fakta.**
- **Tidak punya otak agent sendiri**; ia menjalankan CLI vendor. Modul per vendor di `orca/src/main/` (claude, codex, cursor, gemini, opencode, hermes, dan ±30 lainnya).
- **Dua cara menjalankan.** (1) Terminal PTY interaktif (`node-pty`, `src/main/pty/`). (2) Sesi terstruktur: Claude lewat `@anthropic-ai/claude-agent-sdk` dengan aliran stream-json (`src/main/claude/claude-stream-json-connection.ts:4-5`, `:226`); Codex lewat `codex app-server` (JSON-RPC), dengan argumen `-s read-only -a never app-server` untuk probe (`src/main/codex-cli/codex-read-only-app-server-args.ts:3-9`).
- **Autentikasi.** Orca **tidak menyimpan token**; ia mengarahkan CLI ke folder konfigurasi per profil (`CLAUDE_CONFIG_DIR`) dan bisa membuang variabel autentikasi dari lingkungan anak: `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `AWS_BEARER_TOKEN_BEDROCK` (`src/main/claude-accounts/runtime-auth/environment.ts:8-13`, `:15-21`, `:38-41`). Login dilakukan pengguna di CLI resminya.
- **Penanganan galat.** Bukti keluar proses bertingkat dan pemanen pohon proses anak (`claude-stream-json-connection.ts:13-16`, `:287`, `:300`); galat khusus bila biner tidak ada (`:23`); pembaca batas laju (`src/main/rate-limits/`, tidak dibaca).
- **Orkestrasi.** CLI `orca` dengan Run, Task, Dispatch, gate, kotak pesan, dan pemulihan mutasi (`src/cli/orchestration/`, 30 modul). Skill `orchestration` hanyalah stub yang memuat panduan versi-cocok dari biner (`skills/orchestration/SKILL.md:18-22`, `:44-48`). Jadi koordinatornya adalah **agent CLI itu sendiri** yang memanggil `orca`, bukan mesin Orca.
- **Isolasi worktree:** `src/main/agent-launch/startup-agent-worktree-create.ts` (tidak dibaca isinya).

**Syarat layanan (diakses 2026-11-17).**
- **Anthropic**, halaman resmi Claude Code "Legal and compliance" (`https://code.claude.com/docs/en/legal-and-compliance`): OAuth "is intended exclusively for purchasers of ... subscription plans and is designed to support ordinary use of Claude Code and other native Anthropic applications". Pengembang produk, "including those using the Agent SDK, should use API key authentication". "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. Moreover, developers may not collect, store, or intermediate Claude.ai credentials or session tokens". Tetapi aturan itu tidak mencegah "an end user from signing in to the unmodified Claude Code binary with their own Claude subscription". Batas pemakaian paket mengasumsikan "ordinary, individual usage".
- **OpenAI**, halaman resmi "Authentication" Codex (`https://learn.chatgpt.com/docs/auth`): dua cara masuk (ChatGPT untuk akses langganan, kunci API untuk berbasis pemakaian). "Use API key authentication for programmatic Codex CLI workflows, such as CI/CD jobs." Token akses untuk otomasi hanya untuk workspace Enterprise. Berkas `~/.codex/auth.json` harus diperlakukan seperti kata sandi.
- **Tidak terverifikasi:** Terms of Use OpenAI (halaman menolak diambil, HTTP 403) dan Consumer Terms Anthropic (tidak dibuka). Ringkasan pihak ketiga tentang kelayakan aplikasi "Sign in with ChatGPT" tidak saya pakai sebagai dasar.

**Risiko (penilaian, bukan nasihat hukum).**
1. Works menyimpan token langganan Claude di `secret_store` dan menyuntikkannya ke proses anak (`services/agent/external_agents.py:4-6`). Kalimat "may not collect, store, or intermediate ... session tokens" ditujukan ke pengembang yang melayani pengguna lain. Selama pemilik adalah satu-satunya pengguna dan token itu miliknya sendiri, posisinya lebih dekat ke "end user memakai biner resmi dengan langganannya sendiri". Begitu Works dipakai orang lain (installer dan feed pembaruan sudah ada), pola simpan-token masuk tepat ke larangan itu.
2. Pola Orca (tidak menyentuh token; CLI resmi memakai login-nya sendiri) lebih aman terhadap kedua kebijakan.
3. Otomasi berat lewat langganan (banyak run paralel, jadwal) keluar dari "ordinary, individual usage" dan dari saran OpenAI untuk memakai kunci API pada alur terprogram. Akibat yang mungkin: pembatasan atau penutupan akun. Kebijakan ini bisa berubah tanpa pemberitahuan (tertulis di halaman Anthropic).

## B.5 Ponytail

**Mekanisme (fakta).** Murni teks aturan + hook; tidak ada proxy dan tidak ada kode yang mengubah keluaran.
- Aturannya satu berkas 52 baris (`ponytail/skills/ponytail/SKILL.md`). Isinya aturan **perilaku koding** (perubahan terkecil yang tuntas, pakai ulang yang ada, tanpa abstraksi tak diminta, satu test untuk logika baru), bukan gaya bahasa.
- Hook `SessionStart` menyuntikkan teks itu sebagai konteks tersembunyi dan menulis berkas penanda (`ponytail/hooks/ponytail-activate.js:1-8`). Hook `UserPromptSubmit` melacak perintah ganti level (`hooks/ponytail-mode-tracker.js:66-69`, `:105-107`). Hook subagen menyuntik ke subagen (`hooks/ponytail-subagent.js`).
- **Level** disaring dari satu berkas: baris tabel dan contoh yang bukan level aktif dibuang (`hooks/ponytail-instructions.js:11-41`). Level: `lite` (bangun yang diminta, sebut opsi lebih kecil), `full` (bawaan), `ultra` (juga mempertanyakan permintaan) (`SKILL.md:48-52`). Bawaan bisa diatur lewat variabel lingkungan (`hooks/ponytail-config.js:5`, `:17-18`).
- Tambahan: peta repo ≤ 2.000 karakter saat mulai (`hooks/ponytail-map.js:16`), statusline.

**Klaim hemat.** README benchmark: −53% baris kode, −45% token keluaran, −26% biaya, −41% waktu terhadap tanpa skill (`ponytail/benchmarks/README.md:7-11`). Harness dan metodenya ada di repo (`benchmarks/agentic/`, `benchmarks/results/2026-10-07-agentic.md:1-40`): 39 tugas koding, Claude Code headless, Opus 5.5, 5 run, Bash dimatikan. **Status: klaim dengan harness yang bisa diulang, tidak saya ulang** (butuh kunci dan ±585 sesi). Angka itu hanya berlaku untuk tugas koding di Claude Code; **tidak ada bukti untuk agent seperti Works** (chat umum, model Gemini/Groq).

## B.6 Caveman

**Mekanisme (fakta).** Dua produk dalam satu repo.
1. **Gaya keluaran (skill + hook):** teks aturan 89 baris (`caveman/skills/caveman/SKILL.md`) disuntik hook `SessionStart` (`src/hooks/caveman-activate.js`) dan dilacak hook `UserPromptSubmit` yang mengembalikan `additionalContext` (`src/hooks/caveman-mode-tracker.js:2`, `:236-237`, `:410-411`). Level berupa skill terpisah: `caveman`, `ultracave`, `megacave` (`:186`, `:282`). Sama seperti Ponytail: hanya prompt.
2. **Engine + Gateway (biner Go):** kompresi **konteks masukan**. Engine mengenali bentuk hasil tool (log, JSON, tabel, diff, terminal, HTML) dan memadatkannya sebelum panggilan model berikutnya, menyimpan byte asli secara lokal supaya bisa diambil lagi; bila tidak lebih kecil, teks asli dikembalikan (`caveman/engine/README.md:5-16`; kompresor di `engine/compressors/`). Gateway adalah reverse proxy ganti-base-URL di `127.0.0.1:8787` (`caveman/proxy/README.md:1-8`). Penghematan diberi label `inferred`, tidak pernah `verified` (`proxy/README.md:6-8`, `engine/README.md:18-20`).

**Klaim hemat.**
- Penulisnya sendiri menulis: instruksi "be concise" adalah pembanding yang jujur; di atasnya `/caveman` memangkas **3% lagi pada median** dan `/ultracave` 35% lagi, "not yet re-run" pada aturan terbaru (`caveman/README.md:145`). Metode tiga lengan dijelaskan di `caveman/evals/README.md:9-20`, dengan snapshot di `evals/snapshots/results.json`. **Status: klaim penulis dengan harness yang bisa diulang, tidak saya ulang.**
- Kutipan pihak ketiga di README (Adobe Research, JetBrains; `README.md:116-118`) **tidak saya verifikasi**.
- Angka Engine tidak saya periksa.

**Penilaian.** Untuk Works, nilai "caveman" dasar di atas pengaturan ringkas yang sudah ada kecil menurut angka penulisnya sendiri. Bagian yang secara teknis lebih berarti adalah Engine, dan itu tumpang tindih dengan `tool_compress.py` Works (15.10, mode bayangan; benchmark offline Works: 24,8% token hasil tool, tetapi hanya 1,3% tanpa memotong baris, `docs/PLAN.md:961`).

---

# Bagian C: Analisis celah dan rekomendasi

Kolom "Works sekarang" dan "Rujukan" hanya memuat fakta dengan bukti; rinciannya di Bagian A dan B. Kolom "Alasan" adalah penilaian. Ukuran: S = satu sub-fase kecil (1–3 irisan), M = 2–3 sub-fase, L = butuh ADR dan beberapa sub-fase. ID di kolom pertama dipakai di rencana.

## C.1 Memori belajar sendiri + tool/skill/plugin (Hermes)

| Kemampuan | Works sekarang (bukti) | Rujukan (bukti) | Celah | Rekomendasi | Alasan | Risiko | Ukuran |
|---|---|---|---|---|---|---|---|
| C1-a Tinjauan latar yang menyimpan memori sendiri | Ada, menyala bawaan, simpan otomatis + audit + batal (`learning.py:1-13`, `:360-389`) | Fork agent, tulis langsung (`background_review.py:1-6`) | Tidak ada | **Tolak** (sudah setara) | Bentuknya sama; Works menambah riwayat yang bisa dibatalkan | — | — |
| C1-b Gerbang asal isi sebelum simpan otomatis | Tidak ada; hanya regex dan instruksi model (`learning.py:212-219`, A.6 S2) | Juga tidak ada secara struktural; mengandalkan pola (`threat_patterns.py:1-9`) | Works dan Hermes sama-sama terbuka; Works punya `trace` yang bisa dipakai | **Adaptasi** (perbaikan Works sendiri, bukan tiruan) | Menutup jalur racun memori lintas percakapan dengan biaya kecil | Keamanan: menurunkan risiko. Efek samping: lebih sedikit memori dari giliran yang memakai web | S |
| C1-c Pola anti-racun lebih lengkap | 7 pola (`injection_scan.py:12-20`) | 24 pola + karakter tak terlihat, cakupan bertingkat (`threat_patterns.py:17-26`, `:256-268`) | Works tidak punya pola eksfiltrasi dan pengalihan peran | **Adaptasi** (tulis pola sendiri dari kategori Hermes) | Pemindai dipakai juga oleh supervisor, `/learn`, AGENTS.md; satu perbaikan menguatkan semuanya | Salah positif naik; lisensi nihil bila ditulis ulang | S |
| C1-d Mode "tinjau dulu" untuk memori | Status `pending` sudah ada di `learning_proposals` (`learning.py:43`), tetapi simpan otomatis tidak bisa diubah jadi antre | `write_approval` per subsistem (`write_approval.py:4-12`) | Pemilik tidak bisa memilih "usulkan, jangan simpan" | **Adaptasi**, mati bawaan | Kecil, dan memberi kendali saat pemilik curiga pada kualitas memori | Tidak ada | S |
| C1-e Snapshot memori beku demi cache | Recall dihitung tiap giliran (`agent_memory.py:325-372`) | Snapshot saat sesi mulai (`memory_tool.py:2-5`) | Belum diukur apakah recall Works merusak cache prefiks | **Tunda** | Butuh pengukuran cache hit dulu (data Usage 15.3 ada); tanpa angka ini spekulasi | Regresi relevansi recall | M |
| C1-f Curator untuk skill | Curator hanya untuk memori (`memory_curator.py:1-13`) | Curator skill (`curator.py:1-7`) | Skill buatan agent yang tak terpakai tidak diumurkan otomatis | **Tunda** | `audit-ekosistem.md` sudah menilai item mati secara manual; jumlah skill buatan agent belum terbukti jadi masalah | — | M |
| C1-g Tool, skill, plugin | Registri, supervisor, katalog berpin, gerbang G1–G10 (A.3) | Pemindai statis + tingkat kepercayaan (`skills_guard.py:1-8`) | Tidak ada (kesimpulan `analisis-celah-hermes.md` masih berlaku) | **Tolak** | Works lebih ketat; menambah jalur pasang ala Hermes melonggarkan invarian Fase 19 | Keamanan bila diadopsi | — |

## C.2 Akses jarak jauh + kapabilitas unggulan (OpenClaw)

| Kemampuan | Works sekarang (bukti) | Rujukan (bukti) | Celah | Rekomendasi | Alasan | Risiko | Ukuran |
|---|---|---|---|---|---|---|---|
| C2-a Transport dan gerbang | Listener loopback + `tailscale serve`, Funnel ditolak, daftar putih rute (`remote_access.py:1-14`, `:37-59`) | Empat mode autentikasi termasuk proxy tepercaya (`auth.ts:57-60`) | Tidak ada | **Tolak** | Works lebih sempit dengan sengaja (K8: tanpa port ke internet) | Menambah mode = menambah permukaan serangan | — |
| C2-b Pairing dan token perangkat | Kode sekali pakai 300 dtk, token 30 hari di-hash, cabut (`store/remote.py:22-24`, `:199-259`) | Identitas Ed25519 per perangkat (`device-identity.ts:1`, `:89`) | Token Works adalah bearer; kebocoran token = akses sampai dicabut | **Tunda** | Jalur sudah di dalam tailnet dan HTTPS; kunci per perangkat menambah kode klien dan penyimpanan kunci di browser untuk manfaat kecil pada satu pengguna | Kompleksitas | M |
| C2-c Scope per perangkat | Satu daftar putih untuk semua perangkat (`remote_access.py:37-59`) | 11 scope, termasuk `operator.approvals` (`operator-scopes.ts:1-11`) | Tidak bisa membuat perangkat "hanya lihat" | **Adaptasi** (dua tingkat saja: lihat, lihat + setujui) | Murah (satu kolom + cek di gerbang) dan mengurangi dampak token bocor | Migrasi kecil | S |
| C2-d Notifikasi persetujuan ke HP | Telegram dan WhatsApp saja; tanpa PWA atau push (A.4) | Web Push dengan VAPID lokal (`push-web.ts:91-111`, `approval-web-push.ts:1-2`) | Tanpa Telegram, HP tidak tahu ada kartu menunggu | **Adaptasi**, dengan ADR | Menutup celah terbesar web-remote tanpa relay awan; sudah diusulkan `audit-orca-lanjutan.md` B3 | Keamanan: judul notifikasi lewat layanan push Apple/Google; dependensi baru (pustaka Web Push); dukungan iOS hanya untuk PWA terpasang (belum saya uji) | M |
| C2-e Persetujuan aksi dari jauh | Ada di web-remote, Telegram (tombol), WhatsApp (angka 120 dtk); email tidak bisa (`whatsapp_gateway.py:48-49`, `email_gateway.py:46`) | Manajer persetujuan dengan `allow-always` (`exec-approval-manager.ts:707`) | Tidak ada | **Tolak** | Works sengaja tidak punya "Always" (keputusan pemilik, `apple-design.md` §11 2026-11-02) | — | — |
| C2-f Aplikasi asli iOS/Android, node host, canvas, talk, kanal Discord/Slack/Signal/dll. | Tidak ada | Ada (`apps/`, `src/node-host/`, `extensions/`) | Ada, besar | **Tolak** | Sudah diputuskan tidak dikejar (`parity.md:30`; Discord ditolak di `PLAN.md:830`); biaya rawat tidak sepadan untuk satu pengguna Windows | Toko aplikasi, rantai pasok | L |

## C.3 Banyak provider dengan input sederhana (Opencode)

| Kemampuan | Works sekarang (bukti) | Rujukan (bukti) | Celah | Rekomendasi | Alasan | Risiko | Ukuran |
|---|---|---|---|---|---|---|---|
| C3-a Lapisan abstraksi | 3 adapter, provider sebagai data (`provider_admin.py:23`, `provider_router.py:516-537`) | Protokol + provider tipis, ±38 provider (`providers/deepseek.ts:10-46`) | Tidak ada untuk protokol OpenAI-compat, Anthropic, Gemini | **Tolak** menambah adapter | Hampir semua provider populer berbicara Chat Completions; adapter baru hanya bila pemilik butuh provider yang tidak (mis. Bedrock) | — | — |
| C3-b Daftar provider siap pilih | Tidak ada; ID, jenis, base URL diketik (`providers-section.tsx:73-113`) | Daftar integrasi berprioritas (`auth/login.ts:21-28`) | Ada | **Adopsi** (data preset ±10 provider yang ditulis sendiri) | Menghapus tiga dari empat kolom yang membingungkan pemula | Data preset bisa basi; ditaruh di berkas JSON yang ikut rilis | S |
| C3-c Satu alur "pilih → tempel kunci → uji → selesai" | 4 langkah terpisah; "Key reference" `secret:nama` diketik (`keys-section.tsx:141`, A.1) | `login` satu alur (`auth/login.ts:44-58`) | Ada | **Adopsi** | Ini keluhan intinya; backend sudah punya semua bagian (`secret_store.put`, `put_provider`, `put_model`, `put_role`) | Rahasia tetap hanya lewat `secret_store`; nilai tidak pernah kembali ke UI | M |
| C3-d Uji kunci untuk provider mana pun | Hanya 4 nama tetap (`routers/secrets.py:65-69`) | Tidak diperiksa | Kunci OpenRouter/DeepSeek/dll. tidak bisa diuji | **Adopsi** (GET `{base_url}/models`) | Kecil; hasil yang sama memberi daftar model untuk C3-e | Permintaan ke `base_url` isian pemilik (termasuk localhost untuk Ollama); hanya dari desktop, bukan rute remote | S |
| C3-e Katalog model | Tidak ada; model diketik (`providers-section.tsx:264-281`) | Snapshot models.dev 8,2 MB + pembaruan jaringan (`models-dev.ts:19`) | Ada | **Adaptasi**: ambil daftar dari `/models` provider; harga dan kapabilitas dari preset kecil | Menyelesaikan "jangan mengetik ID" tanpa membundel 8 MB dan tanpa bergantung layanan pihak ketiga | Lisensi data models.dev **tidak saya verifikasi**; `/models` tidak memberi harga | M |
| C3-f Login langganan (ChatGPT, Claude) sebagai provider | Tidak ada; dikecualikan pemilik (`PLAN.md:643`) | Ada (`plugin/provider/chatgpt.ts:22-31`, `claude-agent/`) | Ada | **Tolak** | Keputusan pemilik 2026-10-25 dan kebijakan Anthropic (B.4) | ToS | — |
| C3-g Kapabilitas yang terikat Gemini | Embedding, model bawaan belajar/subagen/judul (`agent_memory.py:39-42`, `learning.py:38`, `subagents.py:37`) | Embedding per provider (`providers/*/embeddings.ts`) | Tanpa kunci Gemini, memori vektor dan beberapa fitur latar tidak jalan | **Tunda** | Peran `light` sudah bisa diarahkan ke provider lain; embedding lintas provider butuh keputusan dimensi vektor (migrasi data) | Migrasi data vektor | M |

## C.4 Orkestrator model Works + Claude CLI + Codex CLI (Orca)

| Kemampuan | Works sekarang (bukti) | Rujukan (bukti) | Celah | Rekomendasi | Alasan | Risiko | Ukuran |
|---|---|---|---|---|---|---|---|
| C4-a Menjalankan Claude Code di worktree | Ada: `coding_agent`, kartu wajib, worktree, alat dibatasi (`external_agents.py:1-13`, `:32-41`) | PTY atau Agent SDK stream-json (`claude-stream-json-connection.ts:4-5`) | Tidak ada untuk tugas satu-tembak | **Tolak** perubahan transport | `claude -p` cukup untuk "titip tugas, terima diff"; stream-json hanya perlu bila ingin percakapan hidup | — | — |
| C4-b Cara autentikasi CLI | Works **menyimpan** token langganan dan menyuntikkannya (`external_agents.py:4-6`); satu token untuk penilai dan agent (A.6 S3) | Tidak menyimpan token; CLI memakai login-nya sendiri, env autentikasi dibuang (`runtime-auth/environment.ts:8-13`, `:38-41`) | Works lebih dekat ke larangan "collect, store" Anthropic bila dipakai orang lain | **Adaptasi**, keputusan pemilik (K-4) | Mengurangi risiko ToS dan memisahkan penilai dari agent | Keamanan dan ToS; mengubah keputusan 15.12 butir 3 | M |
| C4-c Codex CLI sebagai agent kedua | Tidak ada (`external_agents.py:31`; `PLAN.md:722`) | `codex app-server` dan modul Codex (`codex-cli/`, `codex/app-server/`) | Ada | **Adaptasi** (`codex exec` headless, pola sama dengan Claude), keputusan pemilik (K-5) | Struktur `external_agents` sudah per-agent; menambah satu adapter kecil | OpenAI menyarankan kunci API untuk alur terprogram (B.4); format keluaran CLI berubah | M |
| C4-d Beberapa agent sekaligus, adu hasil | 1 agent eksternal bersamaan (`process_manager.py:31`); 15.12-g belum dikerjakan (`PLAN.md:727`) | Race tiga agent, pilih pemenang (audit-orca §2) | Ada | **Tunda** sampai C4-c ada | Tanpa dua agent tidak ada yang diadu; menaikkan konkurensi memperbesar risiko "ordinary usage" | ToS, biaya | M |
| C4-e Orkestrasi model Works bersama CLI | Agent utama memanggil `delegate` (subagen) dan `coding_agent`; workflow 20 langkah (`workflows.py:37`) | Koordinator = agent CLI yang memanggil `orca` (`skills/orchestration/SKILL.md:18-22`) | Belum diperiksa apakah langkah workflow bisa berupa `coding_agent` | **Tunda** (verifikasi dulu) | Works sudah punya koordinator sendiri (agent utama); yang kurang mungkin hanya satu jenis langkah | — | S–M |
| C4-f Terminal PTY, ACP, ±45 agent, tukar akun | Tidak ada | Ada (`src/main/pty/`, `acp/`, `claude-accounts/`) | Ada | **Tolak** | Itu produk Orca (IDE agent); `audit-orca.md` §4.3 sudah menyimpulkan sama. Tukar akun langganan menabrak "ordinary, individual usage" | ToS | L |

## C.5 Ponytail sebagai pengaturan

| Kemampuan | Works sekarang (bukti) | Rujukan (bukti) | Celah | Rekomendasi | Alasan | Risiko | Ukuran |
|---|---|---|---|---|---|---|---|
| C5-a Aturan "perubahan terkecil" untuk tugas koding | Tidak ada pengaturan; `coding_agent` berjalan `--restricted` sehingga plugin Claude Code milik pemilik tidak termuat (`external_agents.py:8`) | 52 baris aturan, level lite/full/ultra (`SKILL.md:48-52`) | Ada, sempit: hanya relevan saat Works mengubah kode | **Adaptasi**: blok aturan tulisan sendiri, tiga level + mati, ditambahkan ke prompt `coding_agent` dan ke giliran yang memakai tool tulis berkas | Mekanismenya hanya teks, jadi murah; manfaat terukur hanya ada untuk tugas koding | Membalik keputusan pemilik 2026-10-25 (`PLAN.md:643`) → K-6. Bisa bertabrakan dengan `response_planner`/`quality_gate`. Hemat untuk Works **belum terbukti** | S |
| C5-b Hook, peta repo, statusline | Hook tool ada (`tool_hooks.py`); peta repo tidak ada | `ponytail-map.js:16` | Tidak relevan | **Tolak** | Works bukan CLI koding; peta repo sudah dilayani `search_files` | — | — |
| C5-c Memasang plugin Ponytail apa adanya | Katalog plugin mendukung paket berisi skill/hooks (A.3) | `plugin.json`, `skills/` | — | **Tolak** | Skill Works dimuat saat dipanggil, bukan selalu-aktif; plugin berhook tidak lolos gerbang G9 (`katalog-kurasi.md`) | — | — |

## C.6 Caveman sebagai pengaturan

| Kemampuan | Works sekarang (bukti) | Rujukan (bukti) | Celah | Rekomendasi | Alasan | Risiko | Ukuran |
|---|---|---|---|---|---|---|---|
| C6-a Jawaban ringkas yang bisa diatur | Preferensi `response_length` brief/standard/detailed, dideteksi dari kalimat pengguna (`account_memory.py:120`, `:181-182`); profil compact/standard/deep (`response_profile.py:164-166`); kebiasaan ringkas terpelajar (`response_habit.py:1-9`) | Aturan 89 baris + level (`skills/caveman/SKILL.md`) | Tidak ada kontrol eksplisit di Settings; nilainya hanya berubah lewat kalimat di chat | **Adaptasi**: kontrol "Answer length" di Settings yang menulis ke preferensi yang sudah ada | Hampir tanpa kode backend baru; memberi pemilik sakelar yang diminta | Tidak ada | S |
| C6-b Gaya "caveman" (buang artikel, fragmen) | Tidak ada | `SKILL.md`; hemat 3% di atas "be concise" menurut penulis (`README.md:145`) | Ada | **Tunda**, sebagai level tambahan "Terse" bila pemilik tetap mau (K-7) | Hemat tambahannya kecil menurut penulisnya sendiri; jawaban Works dibaca di UI dengan tipografi serif, bukan terminal; risiko bertabrakan dengan gerbang kualitas dan kutipan | Kualitas jawaban; membalik keputusan 2026-10-25 | S |
| C6-c Kompresi konteks masukan (Engine) | `tool_compress.py` mode bayangan; keputusan pemilik tertunda sejak 2026-11-02 (`PLAN.md:961`) | Engine Go dengan penyimpanan asli (`engine/README.md:5-16`) | Works belum memutuskan memakai kompresinya sendiri | **Tolak** Engine; **selesaikan** gerbang 15.10 a+b lebih dulu | Works sudah punya padanan berbahasa Python di dalam proses; biner Go + proxy menambah proses dan jalur data baru | Data: semua lalu lintas LLM lewat proxy lokal pihak ketiga | — |
| C6-d Gateway/proxy ganti base URL | Tidak ada; dikecualikan (`PLAN.md:643`, "endpoint `/v1` untuk klien luar") | `proxy/README.md:1-8` | — | **Tolak** | Di luar arsitektur Works | Keamanan | — |

## C.7 Asumsi dan hal yang tidak terverifikasi
1. Suite test Works tidak dijalankan; keadaan hijau diambil dari CI rilis 1.10.0.
2. Empat repo besar hanya dibaca pada berkas yang disebut. `plugins/` dan `plugin-catalog/` Hermes, isi aplikasi asli OpenClaw, dan `rate-limits/` Orca tidak diperiksa.
3. Tidak ada benchmark rujukan yang saya ulang. Semua persentase hemat adalah klaim penulisnya.
4. Syarat layanan: hanya dua halaman dokumentasi resmi yang terbaca (Anthropic "Legal and compliance", OpenAI "Authentication"). Terms of Use lengkap kedua perusahaan tidak terbaca. Ini bukan nasihat hukum.
5. Dukungan Web Push di iOS (hanya PWA terpasang) berasal dari pengetahuan umum, tidak diuji.
6. Lisensi data models.dev tidak diperiksa.
7. Apakah recall memori Works jatuh sebelum atau sesudah batas cache prompt tidak saya telusuri (dasar "tunda" pada C1-e).
8. Apakah langkah workflow bisa memanggil `coding_agent` tidak saya telusuri (C4-e).
9. Ukuran kerja adalah perkiraan kasar.
