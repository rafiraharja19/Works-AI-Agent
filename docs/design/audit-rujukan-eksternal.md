# Audit Works dan enam repo rujukan

Tanggal: 2026-11-17. Works di `main` setelah rilis 1.10.0 (HEAD `477c0327`). Pekerjaan baca-saja; tidak ada kode Works yang diubah. Rencana tindak lanjut: [rencana-adopsi-rujukan.md](rencana-adopsi-rujukan.md). Rencana pelaksanaan audit ini: [rencana-audit-rujukan-eksternal.md](rencana-audit-rujukan-eksternal.md).

## Ringkasan

<!-- RINGKASAN: diisi setelah Bagian C -->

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

<!-- BAGIAN-B -->

---

# Bagian C: Analisis celah dan rekomendasi

<!-- BAGIAN-C -->
