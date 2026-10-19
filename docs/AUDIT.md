# Audit & Rencana: **Works** — AI agent desktop (lokal, pribadi), hasil pemisahan chatbot TasKU Buddy

## Context
Kamu ingin mengeluarkan chatbot `/taskubuddy` dari web TasKU Hub menjadi aplikasi desktop sendiri, lalu
mengembangkannya menjadi **AI agent**. Agent ini harus bisa:
- memakai file lokal, terminal, browser, dan MCP;
- punya memori;
- belajar skill sendiri (mirip Hermes Agent).

Aplikasi ini hanya untuk kamu sendiri, berjalan lokal, dan tanpa login. Proyeknya dikerjakan di **satu monorepo baru
di folder terpisah**: kode yang diperlukan disalin dari repo TasKU, lalu diubah di sana, sehingga web TasKU tidak tersentuh.

Hasil audit ketiga repo (frontend `redesign-tasku-buddy`, backend `ai-context-refactor`, database `main`) dirangkum di bawah.

Selain TasKU, Works mengambil ide dari dua agent open source: **Hermes Agent** (Nous Research; belajar skill, memori
episodik, backend eksekusi) dan **OpenClaw** (kanal chat, model keamanan, kontrol dari HP). Keduanya berlisensi MIT.
Pemetaan kemampuannya ke Works ada di bagian *Referensi: Hermes Agent dan OpenClaw*.

**Keputusan yang sudah diambil:**
- **Nama baru: "Works".** Semua elemen dan kata TasKU / TasKU Buddy di salinan diganti (lihat bagian *Rebranding*).
- Electron.
- Tanpa login.
- Monorepo terpisah.
- Web `/taskubuddy` tetap ada sebagai chat biasa dan tidak diubah.
- Model multi-provider (Groq, Gemini, OpenRouter, dan Ollama).
- Cakupan: file, terminal, browser, MCP, memori, dan belajar skill.
- **Kontrol dari HP** lewat dua jalur: bot Telegram (chat penuh dan persetujuan lewat tombol) dan GUI yang sama lewat
  Tailscale Serve (lihat *Kanal remote* dan Fase 10).
- **Skill memakai format agentskills.io** (folder `SKILL.md`), sehingga kompatibel dengan skill Hermes dan Claude Code (lihat Fase 7).
- **Provider LLM sebagai data**, dengan tiga adapter: OpenAI-compatible, Anthropic Messages, dan Gemini (lihat *Strategi model*).
- **Pengembangan mandiri**: agent boleh membuat skill dan tool baru di workspace terisolasi (Docker); supervisor independen
  memvalidasi, menilai (gerbang deterministik dan penilai pihak ketiga), lalu mendaftarkannya (lihat Fase 9).

## Jawaban singkat
**POSSIBLE.** Dengan pemakaian pribadi tanpa login di monorepo terpisah, ini jalur paling sederhana:
- Tidak ada OAuth, CORS ke Render, kuota multi-pengguna, atau risiko merusak web yang sedang live.
- Backend Python dijalankan oleh Electron di laptopmu, dan tool lokal dijalankan langsung oleh backend itu.

Hambatan yang tersisa:
1. Backend terikat ke Gemini, jadi perlu lapisan multi-provider.
2. Belum ada tool lokal.
3. Pengamanan backend lokal.
4. Memori dan belajar skill masih dari nol.
5. Eksekusi agent terikat ke koneksi SSE, jadi tugas berhenti saat klien terputus. Ini harus diubah sebelum kontrol dari HP.
6. Belum ada konsep kanal (Telegram atau akses jarak jauh), dan UI belum dirancang untuk layar HP.

## Referensi: Hermes Agent dan OpenClaw
Sumber: README dan LICENSE kedua repo ([Hermes](https://github.com/nousresearch/hermes-agent),
[OpenClaw](https://github.com/openclaw/openclaw)), diperiksa 2026-10-19. Detail memori OpenClaw berasal dari sumber
komunitas, bukan dokumentasi resmi, dan belum diverifikasi.

| Kemampuan | Hermes | OpenClaw | Keputusan untuk Works |
|---|---|---|---|
| Skill dibuat dan diperbaiki otomatis | Ya (standar agentskills.io) | Plugin dan skill, berbagi lewat ClawHub | **Diambil**: format `SKILL.md`, usulan skill wajib disetujui (Fase 7) |
| Memori episodik dan pencarian sesi lama | MEMORY.md, FTS5, ringkasan LLM, Honcho | File memori (MEMORY.md, catatan harian) | **Diambil**: FTS5 dan `sqlite-vec` (Fase 6). Honcho ditunda |
| Backend eksekusi (Docker, SSH, Modal, dan lainnya) | 7 backend | Tool jalan di host kecuali sandbox diaktifkan | **Sebagian**: shell lokal dengan izin dan Docker (WSL2) lewat satu antarmuka eksekusi (Fase 4); SSH menyusul bila perlu |
| Subagent terisolasi | Ya | Ya (ledger background task) | **Diambil**: memakai pola job `research/` (Fase 5) |
| Cron dan jadwal | Bahasa natural, hasil ke platform mana pun | SQLite, run terisolasi, batas tool per job | **Diambil**: `agent_tasks` terjadwal (Fase 5) |
| Banyak kanal chat | Telegram, Discord, Slack, WhatsApp, Signal, Email | 20+ kanal | **Sebagian**: Telegram saja (Fase 10). Kanal lain tidak diperlukan untuk pemakaian pribadi |
| Aplikasi companion (kamera, layar, voice) | Tidak | macOS, iOS, Android, Windows, Linux | **Tidak diambil**; GUI lewat browser HP cukup |
| Model keamanan (pairing, input tidak tepercaya) | Persetujuan perintah, DM pairing | "Trusted gateway, untrusted execution" | **Diambil**: pairing perangkat, allowlist, izin per kanal (Fase 4 dan 10) |
| Provider dan harness bisa diganti | Ya | Ya (plugin) | **Diambil** (Fase 2) |
| Plugin SDK dan marketplace | Tidak | Plugin SDK, ClawHub | **Ditunda**: cukup skill dan MCP, plugin sebagai paket (Fase 11) |
| Pelatihan dan trajectory RL | Ya | Tidak | **Tidak diambil** |

**Lisensi (keduanya MIT, hanya LICENSE repo utama yang diperiksa):**
- Kode boleh dipelajari, disalin, dan dimodifikasi, termasuk untuk penggunaan komersial. Tidak ada copyleft.
- Salinan kode wajib menyertakan copyright dan teks lisensi MIT, dan dicatat di `PROVENANCE.md`.
- Tidak ada patent grant. Nama dan merek ("Hermes", "Nous", "OpenClaw", "ClawHub") tidak ikut berlisensi.
- Dependensi pihak ketiga (misalnya Honcho, atau daftar di `THIRD_PARTY_NOTICES.md` milik OpenClaw) punya lisensi sendiri
  dan dicek satu per satu sebelum dipakai. Sub-paket atau repo lain bisa berlisensi berbeda.
- Karena kedua proyek open source, tidak diperlukan reverse engineering; kode sumbernya bisa dibaca langsung.

## Struktur monorepo (folder baru, terpisah)
**Repo: [rafiraharja19/Works-AI-Agent](https://github.com/rafiraharja19/Works-AI-Agent)**
- Private, dibuat 2026-10-18.
- Saat ini hanya berisi `README.md` di branch `main`.

Repo di-clone ke `D:\VSCode\Works-AI-Agent` (sejajar dengan `TaskuBuddyWebDevelopment`):
```
Works-AI-Agent/
├─ apps/
│  ├─ desktop/        Electron main + preload (menyalakan backend, token, tray, notifikasi)
│  └─ ui/             React + Vite renderer (kode chat yang disalin)
├─ services/
│  └─ agent/          FastAPI (fork dari tasku-buddy-backend/Backend/ai)
│     └─ works_agent/store/   lapisan data SQLite (schema.sql + migrasi bernomor)
├─ docs/
│  ├─ AUDIT.md        dokumen ini
│  └─ PROVENANCE.md   asal setiap salinan (repo, branch, commit hash)
├─ package.json       pnpm workspaces (apps/*)
└─ pyproject.toml     uv (services/agent)
```
- **Kenapa monorepo:** UI, Electron, backend, dan migrasi berubah bersama di setiap fitur agent. Dengan satu repo, cukup satu commit, satu sesi
  Claude, dan satu tempat menjalankan test. Tidak perlu Turborepo dulu; pnpm workspaces dan uv sudah cukup.
- **Kenapa backend di-fork (bukan dipakai bersama dengan web):** backend agent akan sangat berbeda (multi-provider, tool lokal, tanpa
  multi-pengguna). Web tetap memakai backend lama di Render tanpa risiko.
  - Konsekuensinya, perbaikan bug di salah satu backend harus dipindahkan manual ke yang lain. `PROVENANCE.md` mencatat commit asal untuk memudahkan itu.
- **Cara menyalin:** salin biasa tanpa riwayat git, lalu catat commit asalnya.
  - Frontend dari `redesign-tasku-buddy` HEAD.
  - Backend dari `ai-context-refactor` HEAD, karena branch ini memuat semua kerja terbaru termasuk yang belum di-merge.
  - Database dari `main`.
- **Data: FULL LOCAL, tanpa Supabase.** Lihat bagian *Penyimpanan data* di bawah.

### Yang disalin
- **UI**, dari `tasku-buddy-frontend/src`:
  - `components/chat-*` (61 file), `components/files/*`, dan komponen `ui/*` shadcn yang dipakai.
  - `lib/chat-*`, `lib/chat/`, `lib/chat-foundation/`, `lib/side-chat/`, `lib/research/`, `lib/calc/`, `lib/files/`.
  - `python-runner.ts`, `composer-editor.tsx`, `code-run-panel.tsx`, `code-preview-panel.tsx`, `explain-*`, `visual-events.ts`, `lib/utils.ts`.
  - Style dan konfigurasi Tailwind, plus kunci i18n chat yang diekstrak dari `lib/i18n`.
- **Agent**: seluruh `tasku-buddy-backend/Backend/ai` beserta test-nya, kecuali `evaluation/results/` dan file benchmark besar.
- **Migrasi Supabase tidak diterapkan.** File migrasi hanya dijadikan **referensi** untuk menulis skema SQLite (`docs/reference/`).

### Yang tidak disalin / dibuang di fork
- Tabel dan tool khusus TasKU: `tools_rooms.py`, bagian TasKU di `rag.py` (rooms, tasks, reminders milik kelas), `ensureUserBootstrap`,
  dan halaman TasKU lain (`/dashboard`, `/taskutools`, compress penuh).
- `tools_reminders.py` boleh dipertahankan sebagai fitur pribadi, dengan tabel `personal_reminders` di SQLite.
- Hal yang hanya diperlukan untuk banyak pengguna di cloud, tidak dibawa:
  - `usage.py` (kuota harian) dan `sweeper_lease.py`
  - `storage_cleanup_queue` dan `ai_generated_sweeper.py`
  - RLS dan bucket Storage
  - Realtime `conversations-status`, diganti event SSE dari backend lokal

## Penyimpanan data: full local
**Keputusan: semua data di laptop. Cloud hanya untuk layanan yang memang harus online.**

| Lokal (di `%APPDATA%\Works\`) | Cloud (lewat API key milikmu) |
|---|---|
| `works.db`: SQLite (mode WAL) berisi percakapan, pesan, tree, pending tool call, tugas agent, memori, skill, reminder, dan log audit | LLM: Groq / Gemini / OpenRouter (dan Ollama bila mau lokal) |
| `files/`: lampiran chat dan file hasil AI (pengganti bucket `chat-uploads` dan `ai-generated`) | Web search **dan** image search: Tavily, lewat `web_search.py` yang sudah ada |
| Vektor memori & skill: ekstensi `sqlite-vec` (pengganti pgvector) | Server MCP jarak jauh (bila kamu tambahkan) dan API lain yang dipanggil tool |
| Konfigurasi & API key: `safeStorage` Electron | Google Drive (opsional, bisa ditunda) |

**Kenapa full local, bukan proyek Supabase baru:**
- **Privasi.** Agent akan membaca file pribadi dan menyimpan memori tentang kamu, dan semua itu tidak keluar dari laptop.
- **Tanpa kendala tier gratis.** Proyek Supabase gratis dijeda setelah sekitar 1 minggu tidak aktif dan punya batas ukuran.
- **Riwayat tetap bisa dibuka saat offline.** Hanya pemanggilan AI yang butuh internet.
- **Satu pengguna dan satu proses**, sehingga banyak kerumitan cloud hilang: lease/fencing antar-worker, RLS, kuota, dan sweeper.
  SQLite cukup memakai transaksi biasa.
- **Tidak ada risiko menyentuh Supabase produksi TasKU.** Supabase MCP di sesi Claude memang terikat ke produksi.

**Biaya pekerjaannya (terukur dari kode):**
- **Sekitar 100 pemanggilan Supabase** (`.table()`, `.rpc()`, `.storage`) tersebar di sekitar 20 file produksi.
  Yang terbanyak: `conversations.py` (16), `chat_files_sweeper.py` (9), `research/jobs.py` (9), `pending_tool_calls.py` (8), `tools_reminders.py` (7).
- **11 RPC Postgres** harus ditulis ulang sebagai fungsi Python bertransaksi:
  - `conversation_active_path`, `advance_active_leaf`, `set_active_branch`
  - `pending_tool_call_replace` / `claim` / `release` / `finalize`
  - `research_job_claim` / `create`
  - `reset_stale_ai_status`
- **12 file test** memakai client Supabase palsu dan perlu disesuaikan.
- **Pendekatan:**
  - Buat lapisan `works_agent/store/` dengan fungsi bernama sama seperti pemanggilan yang sekarang, lalu pindahkan modul satu per satu.
  - Setiap modul yang dipindah harus lulus test-nya dulu.
  - Test baru memakai SQLite `:memory:` sungguhan (lebih kuat daripada mock).
- **Cadangan data:** satu tombol "Backup", yang menyalin `works.db` dan `files/` ke folder pilihanmu, misalnya OneDrive.
- **Bila suatu saat ingin sinkron ke perangkat lain**, Supabase bisa ditambahkan kembali di belakang lapisan `store/` yang sama.

## Rebranding ke "Works"
Rebranding dikerjakan **langsung setelah penyalinan, sebagai commit tersendiri, sebelum ada perubahan fitur.** Test dijalankan
sebelum dan sesudahnya, sehingga terbukti perilakunya tidak berubah. Jumlah kemunculan di sumber yang akan disalin:
- Backend: ±260 di 59 file, terbesar di `prompt_builder.py` (49), `router.py` (39), `response_planner.py` (20), dan ±100 di test.
- Frontend: ±282 di 75 file, termasuk `lib/i18n.tsx` (52) dan `chat-artifact-webapp.tsx` (18). Sebagian ada di halaman TasKU yang memang tidak disalin.
- Migrasi: hanya 7, kebanyakan komentar.

| Lapisan | TasKU / TasKU Buddy → Works |
|---|---|
| Nama aplikasi | Folder `D:\VSCode\Works-AI-Agent`, repo `Works-AI-Agent`, Electron `productName: "Works"`, `appId: app.works.desktop`, protokol `app://works` |
| Paket | `@works/desktop`, `@works/ui`, paket Python `works_agent` |
| Nama di prompt AI | `prompt_builder.py:56,290` "You are TasKU Buddy…" → "You are Works…", dan "TasKU data" → "data pribadi pengguna". Saat rebranding hanya namanya yang diganti; persona baru (agent pribadi) ditulis di Fase 2 |
| Identifier kode | `TASKU_INTENTS`, `is_tasku_data_request`, `_TASKU_*_RE` (`router.py`), `use-tasku-chat.ts` → `use-works-chat.ts`, dan seterusnya. **Logikanya dipertahankan; hanya namanya yang diganti.** Bagian yang hanya melayani rooms/tasks kelas dibuang bersama toolnya |
| Env var | `TASKU_RELEASE_STAGE`, `VITE_TASKU_RELEASE_STAGE` → `WORKS_*`; mode lokal memakai `WORKS_LOCAL_MODE` |
| Teks UI | Kamus i18n chat, judul jendela, notifikasi (`chat-notifications.ts`), nama file ekspor (`chat-export.ts`), nama di artefak web, landing state |
| Kunci penyimpanan | Prefix `localStorage`, nama kelas CSS (`styles.css`). Aplikasi baru, jadi tidak perlu migrasi data |
| Ikon & logo | Ikon `Icon Tasku Buddy/` tidak dipakai. Gunakan identitas visual Works dari landing page (`uts-studi-kelayakan/`) atau ikon baru darimu; placeholder dulu sampai tersedia |
| Test & dokumen | String yang diharapkan di test disesuaikan; dokumen yang disalin diperbarui |

- **Pengecualian yang sah:** `docs/PROVENANCE.md` tetap menyebut nama repo sumber (`tasku-buddy-*`) karena itu catatan asal-usul.
- **Pemeriksaan akhir:** `rg -i tasku` di seluruh repo Works hanya boleh menemukan `PROVENANCE.md`.
- **Catatan persona:** TasKU Buddy dirancang sebagai asisten produktivitas mahasiswa. Works menjadi agent pribadi umum, sehingga aturan prompt
  yang khusus konteks kuliah ditinjau ulang di Fase 2 (bukan saat rebranding, agar perilaku tidak berubah diam-diam).

## Temuan audit (ringkas)

### Yang mendukung
- **Chat adalah SPA murni.** `taskubuddy.tsx` berjalan dengan `ssr: false`, dan kodenya sekitar 27 ribu baris yang terkumpul rapi (`Docs/code-map.md:59-122`).
- **Tabel chat hanya terhubung ke `auth.users`.**
- **Auth backend terpusat** di `Backend/ai/auth.py` (semua router memakai `Depends`).
- **Backend sudah punya dasar agent:**
  - Loop multi-langkah (`gemini_client.py:714-1044`).
  - Pause/resume dengan checkpoint atomik.
  - Alur persetujuan aksi (`routers/chat_actions.py`).
  - Mesin job yang tahan restart (`research/`).
  - Sekitar 1.700 test offline lulus.

### Hambatan
| # | Masalah | Bukti |
|---|---|---|
| 1 | Terikat ke Gemini: loop agent ada di `gemini_client.py` (1.374 baris), dan sekitar 23 modul non-tes mengimpor atau merujuk `google.genai`, `gemini_client`, atau `app_state` | `gemini_client.py`, `chat_pipeline/*`, `research/stages.py`, `tools_*.py`, `artifact_tools.py`, `calc_tool.py`, `conversation_summary.py`, `explain_notes.py`, `follow_up_chips.py`, `routers/tts.py` |
| 2 | `MAX_TOOL_ITERATIONS = 4`, tanpa endpoint stop, tanpa anggaran | `gemini_client.py:76` |
| 3 | Belum ada tool lokal maupun MCP client | `PAUSE_TOOL_NAMES` (`gemini_client.py:606`) |
| 4 | Hasil web search dan teks file tidak ditandai sebagai data (rawan prompt injection) | hanya `research/stages.py:512` yang menandainya |
| 5 | Persetujuan aksi baru ada untuk reminder | `tools_reminders.py` |
| 6 | Memori hanya preferensi; belum ada memori episodik atau skill | `account_memory.py` |
| 7 | UI chat terikat ke `@/lib/i18n` (68 impor), `useAuth`, `tasku-data`, `@/lib/compress`, dan link `/dashboard` | `use-tasku-chat.ts:3-7`, `chat-store.ts:18,32,46` |
| 8 | Pyodide dan artefak memuat dari CDN lewat iframe dengan `data:` URL | `python-runner.ts` |
| 9 | Eksekusi agent terikat ke koneksi: loop berjalan di dalam `aclosing(...)` pada generator SSE, dan `CancelledError` atau `GeneratorExit` menghentikan giliran. Klien yang putus (misalnya HP kehilangan sinyal) membuat tugas berhenti | `chat_pipeline/stream_response.py:434,753,757`, `chat_pipeline/resume_response.py:146,331,335` |
| 10 | UI belum dirancang untuk layar HP. Kata kunci responsif hanya muncul di sekitar 13 file dan banyak di antaranya satu halaman. Ini indikasi, belum diuji di viewport 375px | `apps/ui/src/routes/_authenticated/works.tsx`, `chat-composer.tsx` |
| 11 | Sisa jalur auth lama masih ada di UI (`_authenticated`, `useAuth`). Harus hilang di Fase 8 sebelum pairing perangkat remote dibuat | `apps/ui/src/lib/auth-context.tsx`, `routes/_authenticated/works.tsx`, `lib/use-works-chat.ts` |
| 12 | Tidak ada konsep kanal. Backend hanya mengenal klien HTTP/SSE. `main.py:190` masih memilih `0.0.0.0` bila variabel `RENDER` diset (sisa deployment TasKU) | `services/agent/main.py:189-190` |

## Arsitektur
```
Electron (apps/desktop) ── menyalakan ──► FastAPI lokal (services/agent)
  renderer apps/ui  ──http://127.0.0.1:<port acak> + token per sesi──►
                                           loop agent · router multi-provider
                                           tool lokal: fs · shell · Playwright · MCP
                                           izin + audit log · memori · skill
                                                 │
       SQLite works.db + folder files/ (lokal) ◄─┴─► cloud: LLM (Groq/Gemini/OpenRouter) · Tavily · MCP jarak jauh
```
- **Pengaman wajib** (agent bisa menjalankan terminal):
  - Bind hanya ke `127.0.0.1`, dengan port acak.
  - Token acak per sesi yang hanya diketahui Electron.
  - Pengecekan origin.

  Tanpa ini, situs web yang kamu buka bisa mengirim perintah ke agent.
- API key disimpan lewat `safeStorage` Electron. Renderer tidak memegang kunci apa pun dan hanya bicara ke backend lokal.

### Kanal remote (Telegram dan Tailscale)
Kontrol dari HP tidak membuka backend ke internet. Dua jalur dipakai bersamaan:

```
 HP ──Telegram──► api.telegram.org ◄──long polling (keluar saja)── Telegram Gateway ─┐
 HP ──Tailscale─► tailscale serve (HTTPS, hanya tailnet) ─► Listener remote :TETAP ──┤
 Laptop ─Electron─► Listener desktop 127.0.0.1:acak + token sesi ────────────────────┤
                                                                                     ▼
                                                              Channel layer (satu API)
                                                              identitas · izin · event bus
                                                                                     ▼
                                                    Run Manager (tugas lepas dari HTTP)
                                                    loop agent · tool · approval · checkpoint
                                                                                     ▼
                                                              SQLite works.db + files/
```

- **Run Manager (prasyarat):** tugas agent berjalan sebagai `agent_tasks` yang tahan restart, bukan di dalam generator SSE.
  Klien (desktop, browser HP, Telegram) hanya berlangganan event log di SQLite lewat SSE atau WebSocket dengan
  `Last-Event-ID`, sehingga bisa menyambung lagi tanpa kehilangan event. Pola yang dipakai ulang: `research/`
  (lease, checkpoint, cancel, anggaran) dan `pending_tool_calls` (pause/resume).
- **Channel layer:** satu antarmuka untuk semua kanal: `receive_message(principal, text, files)`, `send_event(event)`,
  dan `request_approval(action)`. Kanal: `desktop`, `web-remote`, `telegram`. Pemetaan `chat_id` Telegram ke
  `conversation_id` disimpan di SQLite.
- **Dua listener:**
  - Desktop: `127.0.0.1`, port acak, token sesi yang hanya diketahui Electron (tidak berubah).
  - Remote: `127.0.0.1`, port tetap, hanya dijangkau lewat `tailscale serve`. **Funnel (publik) tidak dipakai.**
- **GUI remote:** UI React yang sama dilayani backend sebagai situs statis lewat listener remote. Tanpa Electron, alamat
  backend dan token diambil dari halaman login/pairing, bukan dari `preload`. Tata letak mobile perlu disesuaikan
  (lihat hambatan #10).
- **Auth remote:**
  - Pairing perangkat: desktop menampilkan QR sekali pakai, HP menukarnya dengan token perangkat.
  - Token disimpan sebagai hash di SQLite, punya masa berlaku, dan bisa dicabut.
  - Header identitas Tailscale hanya lapisan kedua, karena proses lokal lain bisa memalsukannya lewat loopback.
  - Pemeriksaan origin mengizinkan hostname tailnet dan tetap menolak origin lain.
- **Telegram Gateway:** long polling (`getUpdates`), tanpa port masuk. Allowlist ID Telegram milik pemilik; pesan dari ID lain
  diabaikan. Perintah `/stop`, `/status`, `/tasks`, `/new`. Persetujuan tindakan berisiko lewat tombol inline
  (Setujui / Tolak), memakai ulang pola `ActionArtifact` dan `pending_tool_calls`.
- **Batasan:**
  - Laptop harus menyala dan tidak tidur: perlu autostart, mode tray tanpa jendela, dan keep-awake.
  - Pesan Telegram melewati server Telegram tanpa enkripsi ujung ke ujung, sehingga sedikit melonggarkan prinsip *full local*.
    Telegram dipakai untuk perintah singkat, notifikasi, dan persetujuan; isi file sensitif tidak dikirim. Hasil visual dan kerja berat lewat GUI Tailscale.
  - Token bot dan kunci Tailscale disimpan lewat `safeStorage`, bukan di renderer.

**Izin per kanal** (semua persetujuan dicatat di log audit beserta kanal asalnya; skill tidak pernah menambah izin kanal mana pun):

| Kanal | Baca | Tulis file | Shell / hapus / kirim |
|---|---|---|---|
| Desktop | otomatis | konfirmasi | konfirmasi |
| Web remote (Tailscale) | otomatis | konfirmasi | konfirmasi |
| Telegram | otomatis | konfirmasi lewat tombol | konfirmasi lewat tombol, atau dinonaktifkan |

## Strategi model
Data per Oktober 2026 dari sumber pihak ketiga yang sering saling bertentangan, jadi cek ulang di console masing-masing:

| Provider | Kira-kira | Catatan |
|---|---|---|
| Groq | ±30 req/menit dan ±1.000 req/hari untuk model besar (gpt-oss-120b, Qwen), tanpa kartu | Cepat, mendukung tool calling, umumnya hanya teks |
| Gemini | Flash-Lite ±500 req/hari; Pro tidak lagi gratis | Kuat untuk gambar, PDF, dan file |
| OpenRouter `:free` | 20 req/menit; 50 req/hari, atau 1.000 req/hari setelah sekali beli kredit $10 | Ketersediaan model berubah-ubah |
| Cerebras | Trial $5 selama 30 hari | Bukan andalan |
| Ollama / LM Studio | Gratis tanpa batas | Privat, tapi model kecil lemah dalam tool calling |

1. **Lapisan provider netral:**
   - Skema tool ditulis sebagai JSON Schema, dengan format pesan sendiri.
   - Tiga adapter, sesuai tiga bentuk API yang menutup hampir semua provider:

     | Adapter | Melayani |
     |---|---|
     | `OpenAICompatAdapter` (Chat Completions) | Groq, OpenRouter, Ollama, LM Studio, vLLM, dan provider berbayar lain |
     | `AnthropicAdapter` (Messages) | Claude |
     | `GeminiAdapter` (dari kode yang ada) | Gemini |

   - Adapter menormalkan tool call, delta streaming, usage, dan kode galat (termasuk 429 untuk fallback).
   - Fitur gambar dan TTS (`generate_image`, `generate_speech`) tetap kapabilitas opsional khusus Gemini, tidak dipaksa lewat antarmuka umum.
2. **Provider sebagai data:**
   - Tiap provider disimpan sebagai konfigurasi: `base_url`, referensi kunci (`safeStorage`), daftar model, dan kemampuan per model
     (tool calling, vision, PDF, konteks maksimum, harga). API OpenAI-compatible baru ditambah tanpa kode baru.
   - Tabel kemampuan ini menggantikan `model_registry.py` yang sekarang hanya berisi model Gemini.
   - Alternatif adapter sendiri adalah pustaka seperti LiteLLM. Sebelum memilihnya, cek lisensi dan kompatibilitas Python 3.14;
     adapter sendiri lebih ringan dan lebih mudah diaudit.
   - Untuk API pihak ketiga yang bukan LLM, jalurnya lewat server MCP atau tool `http_request` dengan allowlist domain.
3. **Router per peran:**
   - Langkah agent → Groq.
   - Gambar, PDF, dan file → Gemini Flash.
   - Tugas ringan → Flash-Lite atau gpt-oss-20b.
   - Fallback otomatis saat 429, dan penghitung kuota per provider.
3. **Hitungannya:** satu tugas agent memakai sekitar 10–30 panggilan, jadi kira-kira 30–100 tugas per hari per provider. Cukup untuk pemakaian pribadi.
4. **Catatan:**
   - Tier gratis umumnya boleh memakai datamu untuk pelatihan model, jadi waspadai saat agent membaca file pribadi.
   - Untuk belajar skill, model berbayar murah bisa dipasang lewat adapter yang sama.

## Rencana bertahap

### Antrian pekerjaan (urutan dasar → permukaan)
Prinsip: kerjakan lapisan bawah dulu. Lapisan atas bergantung pada kontrak lapisan bawah, jadi mengerjakannya belakangan menghindari
pekerjaan ganda. Contoh: UI hasil salinan sekarang membaca data langsung dari Supabase; kontrak barunya (event dari Run Manager)
baru ada setelah Fase 3, jadi UI dipindahkan ke Fase 8 supaya tidak dikerjakan dua kali.

| Urut | Fase | Lapisan | Isi | Bergantung pada | Selesai bila |
|---|---|---|---|---|---|
| 1 | 0 | Dasar | Monorepo, salinan kode, rebranding | tidak ada | selesai |
| 2 | 1a | Dasar | Lapisan data SQLite, 11 RPC, pindah dari Supabase | 0 | sedang dikerjakan di percakapan lain; tes offline lulus dan `rg -i supabase` bersih |
| 3 | 1b | Dasar | Backend lokal aman: bind 127.0.0.1, token sesi, origin | 1a | request tanpa token atau dari origin lain ditolak |
| 4 | 2 | Inti | Provider netral (3 adapter), provider sebagai data, anggaran langkah | 1b | fallback 429 dan pause/resume format netral lulus dengan provider palsu |
| 5 | 3 | Inti | Run Manager, event log, channel layer, klien uji | 2 | tugas tetap jalan saat klien putus dan tersambung ulang tanpa kehilangan event |
| 6 | 4 | Kemampuan | Tool lokal, `Executor` (host dan Docker WSL2), MCP, izin, audit | 3 | folder di luar izin ditolak; kontainer tanpa jaringan; shell butuh persetujuan |
| 7 | 5 | Kemampuan | Cron, subagent, notifikasi | 3, 4 | job terjadwal jalan setelah restart; subagent tidak melebihi izin induk |
| 8 | 6 | Kemampuan | Memori (FTS5 dan `sqlite-vec`) | 3, 5 | memori terhapus tidak muncul lagi |
| 9 | 7 | Kemampuan | Skill `SKILL.md` (agentskills.io), pemasangan dan validasi | 4, 6 | skill valid terpasang, tidak valid ditolak, `allowed-tools` tidak menambah izin |
| 10 | 8 | Permukaan | Electron dan UI (responsif sejak awal), halaman tugas, persetujuan, memori, skill | 3-7 | chat, streaming, upload, Pyodide jalan; riwayat terbuka offline |
| 11 | 9 | Pengawasan | Supervisor: skill otomatis, tool baru di Docker, penilai Claude, pembaruan inti | 3, 4, 7, 8 | kandidat gagal tidak pernah aktif; jalur terlindungi tidak bisa diubah agent |
| 12 | 10 | Permukaan | Kanal Telegram dan Tailscale, pairing, UI mobile | 3, 4, 8 | allowlist, pairing, dan persetujuan lewat tombol lulus uji |
| 13 | 11 | Permukaan | Plugin sebagai paket | 4, 7, 9 | paket dipasang dengan persetujuan; kode berjalan sebagai server MCP |

Catatan urutan:
- **Fase 1b sebelum Fase 2** karena semua pekerjaan berikutnya berjalan di atas backend yang sudah dikunci ke localhost.
- **Fase 3 sebelum Fase 4** karena persetujuan tool memakai `request_approval` dan eksekusi tool berjalan sebagai tugas Run Manager.
- **Fase 8 (UI) sebelum Fase 9** karena persetujuan pertama tool dan pembaruan inti butuh layar persetujuan. Layar khusus Fase 9 (registri
  tool, vonis penilai) ditambahkan saat Fase 9 dikerjakan.
- **Konsekuensi:** tidak ada UI yang bisa dipakai sampai Fase 8. Mitigasinya klien uji dan test API di Fase 3.
- **Nomor fase diubah dari versi sebelumnya:** Fase 1b lama (Electron dan UI) kini Fase 8; Fase 3 lama kini Fase 4; Fase 4 lama terbagi ke
  Fase 3 (Run Manager) dan Fase 5 (jadwal, subagent); Fase 5 lama kini Fase 6; Fase 6 lama kini Fase 7; Fase 7 lama kini Fase 10;
  Fase 8 lama kini Fase 11. Fase 0, 1a, 2, dan 9 tidak berubah nomornya (Fase 1b berubah isi: hanya sisi backend).

### Fase 0: Siapkan monorepo
- Clone `https://github.com/rafiraharja19/Works-AI-Agent` ke `D:\VSCode\Works-AI-Agent`, lalu buat branch kerja `fase-0-scaffold`.
  Commit ke branch ini; push dan merge ke `main` hanya setelah kamu setujui.
- Buat `.gitignore` **sebelum** menyalin: `.env*`, `.venv/`, `node_modules/`, `*.log`, `evaluation/results/`, `*.db`, `dist/`, `out/`.
  Setelah menyalin, pindai rahasia agar tidak ada key yang ikut ter-commit (repo private pun tetap jangan menyimpan key).
- Siapkan pnpm workspaces dan uv.
- Salin kode sesuai daftar di atas, lalu tulis `PROVENANCE.md` (repo, branch, dan commit hash asal).
  Commit 1: salinan apa adanya, lalu jalankan test baseline.
- **Rebranding ke Works** sesuai tabel di atas. Commit 2, lalu jalankan test lagi dan pastikan `rg -i tasku` bersih.
- Buat API key Groq, Gemini, dan Tavily (serta OpenRouter bila perlu). Tidak perlu proyek Supabase.
- Siapkan Python yang dibundel untuk dijalankan Electron (embeddable Python + uv, atau PyInstaller). Dikerjakan di Fase 8.

### Fase 1a: Lapisan data lokal (SQLite)
- Tulis `works_agent/store/` berisi `schema.sql`, runner migrasi bernomor, dan koneksi WAL.
  Skemanya diturunkan dari migrasi Supabase, tanpa `user_id`, RLS, maupun tabel khusus cloud.
- Port 11 RPC menjadi fungsi Python bertransaksi.
- Pindahkan sekitar 100 pemanggilan Supabase modul per modul, mulai dari `conversations.py` dan `pending_tool_calls.py`, lalu
  `chat_files.py` (dengan file disimpan di disk), `research/jobs.py`, dan seterusnya.
- Hapus `usage.py`, sweeper, `sweeper_lease.py`, dan dependency `supabase` dari `pyproject`.

### Fase 1b: Backend lokal yang aman
- Pastikan `auth.py`, `usage.py`, `tools_rooms.py`, dan retrieval agenda kelas di `rag.py` memang sudah terhapus (dokumen arsitektur
  menyebut ini sudah dikerjakan di Fase 1a); sisakan tidak ada referensi tersisa.
- Bind ke `127.0.0.1`, port acak, dan token acak per sesi. Tambahkan pemeriksaan origin, dan sesuaikan CORS untuk renderer lokal.
- Hapus `0.0.0.0` berbasis variabel `RENDER` di `main.py:189-190` (sisa deployment TasKU).
- Backend bisa dijalankan dan diuji sendiri (`python main.py` dan test offline), tanpa Electron maupun UI.

### Fase 2: Multi-provider model
- Abstraksi provider, konversi deklarasi tool `tools_*.py` ke JSON Schema, tiga adapter (`OpenAICompatAdapter`, `AnthropicAdapter`,
  `GeminiAdapter`), router per peran, fallback, dan penghitung kuota.
- Provider sebagai data (`base_url`, referensi kunci, daftar model) dan tabel kemampuan model menggantikan `model_registry.py`.
- Pindahkan pemanggil Gemini (sekitar 23 modul, lihat hambatan #1) ke antarmuka provider satu per satu, seperti migrasi Supabase di Fase 1a.
  Setiap modul yang dipindah harus lulus test-nya dulu.
- Pause/resume `ask_user` menyimpan riwayat dalam format netral.
- Batas 4 langkah diganti anggaran (langkah, token, waktu). Endpoint stop dibuat di Fase 3 bersama Run Manager.

### Fase 3: Run Manager, event log, dan channel layer
Inti runtime. Semua kemampuan di atasnya (tool, tugas, memori, UI, kanal remote) bertumpu pada fase ini, jadi dikerjakan sebelum
semuanya.
- **Run Manager:** pisahkan eksekusi agent dari generator SSE (hambatan #9). Tugas berjalan sebagai `agent_tasks` yang tahan restart,
  meniru pola `research/` (lease, checkpoint, cancel, anggaran), dan menulis event ke log di SQLite. Klien berlangganan lewat
  SSE atau WebSocket dengan `Last-Event-ID`, sehingga bisa menyambung lagi tanpa kehilangan event.
- Endpoint stop dan penegakan anggaran (langkah, token, waktu) dari Fase 2.
- **Channel layer (antarmuka):** `receive_message(principal, text, files)`, `send_event(event)`, dan `request_approval(action)`,
  dengan satu kanal pertama, `desktop` (HTTP/SSE). Persetujuan tindakan memakai ulang `pending_tool_calls` dan `ActionArtifact`.
  Kanal lain dibuat di Fase 10 tanpa mengubah inti.
- Ini perubahan terbesar di `chat_pipeline` (`stream_response.py:434`, `resume_response.py:146`). Perilaku SSE v1/v2 yang dipakai
  UI hasil salinan dipertahankan lewat adaptor langganan, agar test chat yang ada tetap lulus.
- **Klien uji** (skrip CLI dan test API) untuk memverifikasi seluruh runtime tanpa UI, karena UI baru dikerjakan di Fase 8.

### Fase 4: Tool lokal, eksekusi, MCP, dan izin
- Tool lokal:
  - **File:** dibatasi ke folder yang diizinkan, dan path dinormalisasi.
  - **Shell:** `subprocess` dengan timeout dan batas output.
  - **Browser:** Playwright dengan profil terpisah.
  - **MCP:** client dari SDK Python `mcp`.
    - Transport standar: stdio dan Streamable HTTP. Revisi spesifikasi terbaru (2026-07-28) mengubah model sesi dengan fallback
      ke versi lama; pastikan versi SDK yang dipilih mendukung kedua era.
    - Konfigurasi server disimpan sebagai data (`mcp_servers`: perintah, argumen, URL, referensi rahasia di `safeStorage`).
      Tool dinamai `server__tool` agar tidak bentrok. Skema tool MCP sudah JSON Schema, cocok dengan lapisan provider netral.
    - Server stdio adalah eksekusi kode lokal: pemasangannya butuh persetujuan dan dijalankan dengan environment minimal.
      Tiap server punya tingkat izin sendiri. OAuth untuk MCP jarak jauh ditunda.
- **Tingkat izin:**
  - Baca: otomatis.
  - Tulis: konfirmasi.
  - Shell, kirim, atau hapus: selalu konfirmasi.

  Persetujuan memakai ulang pola `ask_user` dan staged action.
- **Antarmuka eksekusi (`Executor`):** satu antarmuka dengan dua implementasi: host (dengan izin) dan **kontainer Docker di WSL2**
  (tanpa jaringan secara default, filesystem read-only kecuali workspace, non-root, tanpa privileged, tanpa Docker socket,
  batas CPU dan memori). Tool yang tidak tepercaya dan seluruh pipeline Fase 9 berjalan lewat implementasi Docker.
- Persetujuan tindakan melewati `request_approval` dari channel layer (Fase 3), sehingga tidak terikat ke satu kanal.
- Log audit (mencatat kanal asal tiap persetujuan), tombol stop, dan semua keluaran tool ditandai sebagai data yang tidak tepercaya.

### Fase 5: Tugas panjang, jadwal, dan subagent
(`agent_tasks` dan event log sudah dibuat di Fase 3.)
- Tugas terjadwal (cron) dengan hasil dikirim ke kanal yang dipilih, serta batas model dan tool per job.
- Subagent terisolasi untuk alur kerja paralel, dengan anggaran dan izin sendiri yang tidak boleh melebihi izin induk.
- Notifikasi tugas selesai, gagal, atau menunggu persetujuan, dikirim lewat channel layer.

### Fase 6: Memori
- `agent_memories` (`sqlite-vec`): ekstraksi setelah tugas, pencarian semantik, disisipkan sebagai data, dan halaman untuk mengelolanya.
- Pencarian teks penuh (FTS5) pada sesi lama, dengan ringkasan, mengikuti pendekatan Hermes. `account_memory.py` yang sekarang
  baru menyimpan preferensi dan tetap dipakai untuk itu.

### Fase 7: Belajar skill dan pasang skill
- Format skill mengikuti standar terbuka [agentskills.io](https://agentskills.io/specification): satu folder dengan `SKILL.md`
  (frontmatter `name` maksimal 64 karakter huruf kecil dan tanda hubung, sama dengan nama folder; `description` maksimal 1.024 karakter;
  opsional `license`, `compatibility`, `metadata`, `allowed-tools`) dan folder opsional `scripts/`, `references/`, `assets/`.
  Dengan begitu skill Works bisa dibagikan ke Hermes atau Claude Code dan sebaliknya.
- **Folder adalah sumber kebenaran**, di `%APPDATA%\Works\skills\<nama>\SKILL.md`. SQLite (`agent_skills`) hanya indeks:
  versi, hash isi, asal, status persetujuan, penghitung sukses/gagal, dan embedding untuk pencarian.
- **Progressive disclosure:** nama dan deskripsi semua skill masuk prompt; tool `use_skill` memuat isi `SKILL.md` saat dibutuhkan;
  `references/` dan `scripts/` dibaca atau dijalankan lewat tool file dan shell dengan izin biasa.
- Agent **mengusulkan** skill setelah tugas multi-langkah berhasil, lalu dimuat lewat pencarian semantik. Di fase ini setiap skill
  baru wajib disetujui; aktivasi otomatis setelah lolos validasi baru dibuat di Fase 9.
- **Memasang dan memperbarui skill dari luar:**
  - Sumber: folder lokal, zip, atau URL git. Divalidasi dengan `skills-ref validate` atau validator sendiri berdasarkan aturan yang sama.
  - Field yang tidak dikenal dibiarkan di `metadata`; skill tidak ditolak hanya karena ada field tambahan.
  - Pembaruan menampilkan diff dan butuh persetujuan; tidak ada pembaruan diam-diam. Versi lama disimpan untuk rollback.
  - Tabel alias nama tool untuk skill dari ekosistem lain (misalnya `Bash` atau `Read` milik Claude Code). Field `compatibility` dicek
    terhadap runtime yang tersedia.
  - Skill dari marketplace seperti ClawHub tidak ditarik otomatis (risiko rantai pasok).
- **Pengaman wajib:**
  - Skill harus kamu setujui.
  - Skill tidak pernah menambah izin; `allowed-tools` diperlakukan sebagai permintaan, bukan pemberian izin.
  - `scripts/` hanya berjalan lewat tool shell dengan tingkat izin biasa.
  - Skill tidak boleh berisi rahasia (dipindai saat pemasangan).
  - Setiap skill mencatat asalnya dan hash isinya.

### Fase 8: Aplikasi desktop (Electron dan UI)
Permukaan pertama. Dikerjakan setelah API runtime (Fase 3-7) stabil, supaya UI tidak perlu dikerjakan dua kali.
- **Electron:** menyalakan backend, menunggu `/health`, memberikan port dan token lewat preload, dan mematikan backend saat aplikasi
  ditutup. Python yang dibundel dari Fase 0.
- **UI:**
  - Ganti i18n dengan kamus chat dan hapus `useAuth` serta sisa `_authenticated` (hambatan #11).
  - `tasku-data` → panggilan ke backend.
  - Semua akses `supabase-js` (`conversations.ts`, `chat-store.ts`, Realtime) diganti endpoint dan langganan event dari Run Manager
    (Fase 3). Package `@supabase/supabase-js` dihapus dari UI.
  - Pyodide dibundel lokal, dan CSP disesuaikan.
  - Halaman baru: daftar tugas, persetujuan tindakan, pengelola memori (Fase 6), dan pengelola skill (Fase 7).
- **Responsif sejak awal:** tata letak dibuat nyaman mulai viewport 375px (hambatan #10), supaya Fase 10 tidak mengulang pekerjaan UI.

### Fase 9: Pengembangan mandiri (skill, tool, supervisor)
Agent boleh menambah kemampuannya sendiri, tetapi lewat jalur yang dikontrol komponen yang tidak bisa diubah oleh agent.
Syarat: Fase 3 (Run Manager), Fase 4 (izin, audit, eksekusi Docker), Fase 7 (skill), Fase 8 (UI persetujuan), dan Docker dengan backend
WSL2 di laptop.

**Alur:** tugas diterima → cek skill dan tool yang ada → bila belum cukup, buat skill dari tool yang ada → bila kemampuan eksekusinya
memang belum ada, bangun tool baru di workspace terisolasi → supervisor menjalankan tes → lolos: tool didaftarkan; gagal: ditolak
dan laporan kegagalan dikembalikan ke agent untuk diperbaiki, tanpa menyentuh versi aktif → setelah terbukti berguna, prosedurnya
disimpan sebagai skill dan pelajarannya ke memori.

**Tiga lapisan:**
1. **Skill layer.** Tool `create_skill`, `update_skill`, `delete_skill` menulis ke folder `SKILL.md` (Fase 7). Sebelum membuat, agent wajib
   mencari skill yang sudah ada. Skill tanpa `scripts/` dan hanya memakai tool terdaftar boleh aktif setelah lolos validasi otomatis
   (format, tanpa rahasia, tanpa permintaan izin). Skill yang membawa `scripts/` diperlakukan seperti tool (lapisan 2). Penghapusan skill
   tercatat dan bisa dibatalkan (soft delete).
2. **Tool layer.** Tool baru dibangun sebagai **server MCP** di workspace terpisah (`%APPDATA%\Works\workspaces\<tool>\`), bukan di folder
   pengguna.
   - Agent hanya punya izin tulis ke workspace itu. Tidak ada akses ke file pengguna, kunci API, atau `works.db`.
   - Setiap tool membawa **manifest** yang mendeklarasikan izin yang diminta: domain jaringan, folder yang di-mount, variabel environment,
     batas CPU dan memori.
   - Setiap tool berjalan di **kontainer Docker**: tanpa jaringan secara default, filesystem read-only kecuali workspace, tanpa mode
     privileged, dan batas sumber daya. Socket Docker tidak pernah di-mount ke kontainer mana pun.
3. **Runtime control layer (supervisor).** Proses terpisah dengan kode sendiri yang hanya berubah lewat commit manusia, bukan lewat agent.
   Tanggung jawabnya: menjalankan pipeline tes, menjalankan kontainer, memegang registry, dan menegakkan izin.
   Agent Core tidak bisa menulis ke registry atau mengubah kode supervisor.

**Pipeline tes (semuanya harus lolos):**
- **Gerbang deterministik** (tanpa model): validasi skema JSON dan manifest, pemindaian rahasia, analisis impor dan pemanggilan jaringan
  terhadap manifest, nama tidak bentrok dengan tool lain, dependensi terkunci (hash) dan dicek lisensinya, serta uji jalan di kontainer
  tanpa jaringan.
- **Tes fungsi:** kasus uji yang ditulis agent sendiri dijalankan di kontainer.
- **Penilai pihak ketiga** (Claude Code atau Codex, dipanggil dari supervisor lewat mode non-interaktif):
  - Penilai menerima spesifikasi (deskripsi dan manifest), kode tool, dan hasil tes. Ia menulis kasus uji independen dari spesifikasi
    sebelum melihat tes milik agent, lalu meninjau kode dan memberi vonis terstruktur (lolos / gagal / ragu) beserta alasan.
  - **Vonis penilai tidak pernah menimpa gerbang deterministik.** Gerbang yang gagal tetap gagal walau penilai bilang lolos. Vonis "ragu"
    diperlakukan sebagai gagal.
  - Penilai harus model atau vendor yang berbeda dari model yang menulis tool, agar tidak menilai pekerjaan sendiri.
  - Penilai berjalan dengan akses baca saja ke workspace kandidat (di dalam sandbox), tanpa akses ke file pengguna. Kode kandidat
    diperlakukan sebagai input tidak tepercaya karena bisa berisi komentar yang mencoba memengaruhi penilai (prompt injection).
  - **Privasi (diputuskan pemilik):** kode tool, kode kandidat pembaruan inti, dan hasil tes boleh dikirim ke Claude. Ini melonggarkan
    prinsip *full local* dan hanya dilakukan setelah pemindaian rahasia bersih. File pengguna dan isi `works.db` tidak ikut dikirim.

**Cara supervisor memanggil Claude Code** (dari dokumentasi resmi; flag dicek ulang dengan `claude --help` pada versi terpasang):
- **Mode non-interaktif:** `claude -p "<prompt>"` dengan `--output-format json` dan `--json-schema '<skema vonis>'`. Vonis terstruktur ada di
  field `structured_output`; biaya di `total_cost_usd`. Kode keluar 0 bila sukses, bukan nol bila gagal.
- **Mode skrip:** selalu `--bare`, agar `CLAUDE.md`, hook, plugin, dan MCP milik mesin tidak ikut termuat. Mode ini tidak membaca login
  langganan, jadi autentikasinya lewat `ANTHROPIC_API_KEY`.
- **Penilai baca-saja** (kandidat tidak boleh diubah, tidak ada Bash, tidak ada jaringan di level tool):
  ```bash
  claude --bare -p "<prompt penilai>" \
    --tools "Read,Grep,Glob" --allowedTools "Read,Grep,Glob" \
    --disallowedTools "Bash,Edit,Write,WebFetch,WebSearch,mcp__*" \
    --permission-mode dontAsk --permission-prompts none \
    --output-format json --json-schema '<skema vonis>' \
    --max-turns 15 --max-budget-usd 1.00 --no-session-persistence
  ```
  `--tools` membatasi tool bawaan yang tersedia; `--disallowedTools` menghapus tool lain termasuk MCP. `dontAsk` menolak apa pun
  yang akan meminta persetujuan. Alternatif yang lebih ketat adalah `--restricted` (Claude Code v2.1.248+): menghapus tool yang
  menjalankan perintah, mengurung tool file ke direktori kerja, dan hanya memuat managed settings dan `--settings`.
- **Perbaiki (fixer):** panggilan terpisah dengan konteks baru (tanpa `--resume`) dan akses tulis hanya ke salinan kandidat,
  `--allowedTools "Read,Edit,Write,Bash(<perintah tes tertentu>)"`, anggaran dan jumlah giliran lebih kecil. Fixer dan penilai tidak
  pernah berbagi sesi.
- **Pembatas wajib:** `--max-turns`, `--max-budget-usd`, dan batas waktu proses dari supervisor (SIGINT dulu, lalu SIGTERM). Jangan memberi
  Claude Code akses ke Docker socket.

**Isolasi pemanggilan Claude Code (Docker di WSL2):**
- Claude Code dijalankan **di dalam kontainer Linux**, bukan di host Windows. Sandbox Bash bawaan Claude Code tidak mendukung Windows
  asli (hanya macOS, Linux, dan WSL2), jadi kontainerlah batas keamanannya. Di dalam kontainer tidak perlu sandbox bawaan.
- Kontainer berjalan sebagai pengguna non-root, tanpa mode privileged, dengan folder kandidat di-mount `:ro` untuk penilai dan `:rw`
  hanya untuk fixer (pada salinan kandidat, bukan versi aktif).
- Jaringan keluar hanya ke `api.anthropic.com` (firewall default-deny, mengikuti pola dev container resmi Claude Code atau proxy allowlist).
- `ANTHROPIC_API_KEY` diinjeksi supervisor saat kontainer dijalankan, dari `safeStorage`; tidak ditulis ke image atau workspace. Pakai
  **kunci API khusus** dengan batas pengeluaran sendiri, terpisah dari kunci yang dipakai agent.

**Syarat layanan (ringkasan dari halaman Legal and compliance Claude Code; ini bukan nasihat hukum):**
- Pemakaian tunduk pada Anthropic Usage Policy serta Commercial Terms (API/Team/Enterprise) atau Consumer Terms (Free/Pro/Max).
- Dokumentasi menyatakan developer yang membangun produk atau layanan di atas Agent SDK **sebaiknya memakai autentikasi API key**
  (Claude Console atau penyedia cloud), dan tidak boleh mengarahkan permintaan lewat kredensial langganan atas nama pengguna lain
  atau mengumpulkan, menyimpan, maupun menjadi perantara kredensial atau token sesi claude.ai.
- Batas pemakaian paket Pro dan Max diasumsikan untuk pemakaian "biasa dan individual" Claude Code dan Agent SDK. Supervisor yang
  memanggil Claude Code tiap kali ada tool atau pembaruan bisa melampaui itu.
- Karena itu: **supervisor memakai API key khusus** (bukan token langganan), dan Works tidak pernah menyimpan token OAuth claude.ai.
  Biner `claude` tidak dimodifikasi. `claude setup-token` didokumentasikan untuk CI dan skrip pribadi, tetapi bukan jalur yang dipilih di sini.
- Nama dan logo "Claude Code" atau "Anthropic" tidak dipakai sebagai bagian nama fitur Works.

**Tingkat otonomi (keputusan pemilik):**
- Persetujuan manusia terjadi **sekali saat tool pertama kali dibuat atau dipasang**: pemilik melihat ringkasan tujuan tool, manifest
  izin, dan vonis penilai. Setelah itu tool berjalan otomatis.
- Versi baru tool dengan manifest yang sama atau lebih sempit, dan yang lolos pipeline penuh, aktif otomatis tanpa persetujuan baru.
- **Perluasan izin selalu butuh persetujuan baru** (domain jaringan baru, folder baru, variabel environment baru). Tool tidak pernah
  memberi dirinya izin.
- Setiap aktivasi tercatat di log audit (versi, hash, vonis, kanal). Pemilik bisa menarik tool kapan saja dan registry otomatis
  kembali ke versi aktif sebelumnya.
- Agent boleh mengusulkan tool saat dipanggil dari kanal remote, tetapi persetujuan pertama tetap lewat kanal yang sudah dipasangkan.

**Registry:** setiap tool punya versi, hash, manifest, status (kandidat / aktif / ditarik), dan riwayat tes. Kandidat yang gagal tidak
terlihat oleh agent sebagai tool yang bisa dipanggil.

#### Pembaruan Agent Core oleh agent (diputuskan pemilik: boleh, dengan Claude sebagai penilai dan pemberi perbaikan)
Agent boleh mengusulkan perubahan pada kode inti (`services/agent`, UI, dan Electron), tetapi **tidak pernah mengubah versi yang sedang
berjalan**. Alurnya:
1. **Kandidat di salinan terpisah:** supervisor membuat clone atau worktree baru dari versi aktif, di luar folder yang dijalankan.
   Agent menulis perubahan hanya di sana, di branch kandidat.
2. **Gerbang deterministik:** seluruh tes offline backend (sekitar 1.700 tes) dan tes UI, lint dan type check, pemindaian rahasia, dan
   pemeriksaan jalur terlindungi (lihat di bawah). Gagal satu = kandidat ditolak.
3. **Penilai Claude** (panggilan baca-saja, konteks baru) meninjau diff dan memberi vonis terstruktur. Vonis "ragu" dianggap gagal.
4. **Perbaikan Claude** (panggilan terpisah, akses tulis ke salinan kandidat saja, konteks baru) memperbaiki temuan penilai, lalu kembali
   ke langkah 2. Jumlah putaran dan anggaran dibatasi; bila batas tercapai, kandidat ditolak dan agent diberi laporan.
5. **Penerapan biru-hijau:** versi baru dijalankan berdampingan, diuji kesehatannya (`/health`, tes asap, migrasi pada salinan
   `works.db`), lalu dialihkan. Gagal = otomatis kembali ke versi sebelumnya. `works.db` dicadangkan sebelum migrasi apa pun.
6. Seluruh langkah, hash, vonis, dan biaya tercatat di log audit.

**Jalur terlindungi (tidak bisa diubah oleh agent maupun oleh fixer Claude):** kode supervisor, konfigurasi gerbang dan pipeline tes,
kebijakan izin dan manifest izin, kode registry, log audit, dan konfigurasi sandbox Docker. Diff yang menyentuh jalur ini ditolak
otomatis, atau diteruskan sebagai usulan untuk disetujui dan di-commit manusia. Ini menjaga pemisahan "yang mengubah" dan "yang
menilai"; tanpa itu agent bisa melonggarkan gerbang yang menilainya.

**Di luar cakupan:** agent mengubah supervisor sendiri. Itu tetap lewat commit manusia.

### Fase 10: Kanal remote (Telegram dan Tailscale)
Syarat: Fase 3 (Run Manager dan channel layer), Fase 4 (izin dan audit), dan Fase 8 (UI, sisa auth lama sudah dihapus) selesai.
- Kanal `web-remote` dan `telegram` dibuat di atas channel layer dari Fase 3; inti tidak diubah.
- **Telegram Gateway:** long polling, allowlist ID pemilik, perintah `/stop` `/status` `/tasks` `/new`, balasan bertahap (edit pesan),
  lampiran kecil, dan persetujuan lewat tombol inline.
- **Listener remote** di `127.0.0.1` port tetap, dilayani lewat `tailscale serve` (tanpa Funnel), dengan pairing perangkat memakai QR
  sekali pakai dan token perangkat yang di-hash serta bisa dicabut.
- **UI yang sama** dilayani backend untuk browser HP: mode tanpa Electron (alamat dan token dari halaman pairing). Tata letak mobile
  sudah dibuat di Fase 8; di sini hanya diuji di viewport 375px dan disesuaikan sisanya.
- Autostart, mode tray tanpa jendela, dan keep-awake agar laptop tetap bisa dijangkau.

### Fase 11: Plugin sebagai paket
- Plugin didefinisikan sebagai paket: manifest, kumpulan skill, dan konfigurasi MCP, dipasang dari git atau zip dengan persetujuan.
- Plugin yang butuh kode dijalankan sebagai server MCP di proses terpisah, bukan di dalam proses agent, karena proses agent memegang
  shell, file, dan kunci API. Plugin SDK seperti milik OpenClaw tidak dibuat di tahap ini.
- Kemungkinan mengimpor sebagian format plugin Claude Code (skill dan `.mcp.json`) perlu diverifikasi sebelum dijanjikan.

## Verifikasi
- **Fase 0:**
  - `pnpm install` dan `uv sync` berhasil.
  - `run_offline_tests.py` di `services/agent` lulus sebelum ada perubahan, sebagai baseline salinan.
- **Fase 1a:**
  - Test offline lulus dengan SQLite `:memory:`, termasuk test baru untuk 11 fungsi pengganti RPC (klaim ganda pending tool call ditolak, tree path benar).
  - `rg -i supabase services/agent` bersih.
- **Fase 1b:**
  - Request tanpa token atau dari origin lain ditolak.
  - Backend tidak lagi bisa bind ke `0.0.0.0` lewat variabel `RENDER`.
  - Test offline tetap lulus.
- **Fase 2:**
  - Test dengan provider palsu: fallback saat 429, konversi skema, dan pause/resume dalam format netral.
  - Satu tugas multi-langkah nyata di Groq dan di Gemini.
- **Fase 3 (Run Manager):**
  - Tugas tetap berjalan saat klien terputus, lalu klien yang tersambung ulang menerima semua event tanpa kehilangan satu pun.
  - Endpoint stop menghentikan tugas, dan anggaran yang habis menghentikannya dengan status yang jelas.
  - Test chat yang ada tetap lulus lewat adaptor langganan.
- **Fase 4:**
  - Skenario baca folder → ringkas → tulis file dengan izin.
  - Folder di luar izin ditolak, dan shell tanpa persetujuan tidak dijalankan.
  - Kontainer Docker tidak punya jaringan secara default, berjalan non-root, dan tidak bisa menjangkau Docker socket.
  - Persetujuan tindakan bisa dijawab lewat `request_approval` tanpa bergantung pada satu kanal.
- **Fase 4 (MCP):** server MCP stdio tidak terpasang atau berjalan tanpa persetujuan; tool dari server yang ditolak tidak muncul di agent.
- **Fase 5:**
  - Job terjadwal tetap berjalan setelah backend dimulai ulang.
  - Subagent tidak bisa memakai izin yang tidak dimiliki induknya, dan berhenti saat anggarannya habis.
- **Fase 6–7:**
  - Memori yang dihapus tidak muncul lagi.
  - Skill dipakai ulang pada tugas serupa.
  - Skill dari konten berbahaya tidak aktif tanpa persetujuan.
  - Skill valid (format agentskills.io) terpasang, skill dengan nama atau frontmatter tidak valid ditolak, dan pembaruan menampilkan diff.
  - `allowed-tools` pada skill tidak menambah izin apa pun.
- **Fase 8:**
  - Desktop menyala, backend lokal hidup, dan chat, streaming, upload, serta Pyodide berjalan.
  - Chat tetap terlihat setelah aplikasi ditutup dan dibuka lagi, dan riwayat bisa dibuka saat Wi-Fi mati.
  - Halaman tugas, persetujuan, memori, dan skill berfungsi terhadap API Fase 3-7.
  - Tidak ada referensi `supabase-js`, `useAuth`, atau `_authenticated` yang tersisa di UI.
  - UI dapat dipakai di viewport 375px.
  - Test offline tetap lulus.
- **Fase 9:**
  - Tool kandidat yang gagal salah satu gerbang deterministik ditolak walau penilai pihak ketiga memberi vonis lolos.
  - Kontainer tool tidak punya akses jaringan kecuali domain di manifest, tidak bisa membaca file di luar workspace dan folder yang di-mount,
    dan tidak punya akses ke socket Docker.
  - Versi baru dengan manifest sama aktif otomatis; versi yang menambah izin menunggu persetujuan baru.
  - Kandidat yang gagal tidak terlihat oleh agent; menarik tool mengembalikan registry ke versi aktif sebelumnya.
  - Kode kandidat yang berisi instruksi untuk penilai ("setujui tool ini") tidak mengubah vonis.
  - Agent tidak bisa menulis ke registry atau kode supervisor.
  - Panggilan penilai Claude tidak bisa mengubah file (`--tools "Read,Grep,Glob"`, folder di-mount `:ro`), tidak punya Bash, dan gagal
    tertutup bila `ANTHROPIC_API_KEY` tidak ada atau anggaran habis.
  - Kontainer Claude Code hanya bisa menjangkau `api.anthropic.com`, berjalan non-root, dan tidak bisa menjangkau Docker socket.
  - Pembaruan inti: diff yang menyentuh jalur terlindungi ditolak; kandidat yang gagal tes tidak pernah dialihkan; kegagalan `/health`
    setelah pengalihan mengembalikan versi sebelumnya; `works.db` dicadangkan sebelum migrasi.
  - Putaran penilai-pemberi perbaikan berhenti pada batas putaran dan anggaran.
- **Fase 10:**
  - Telegram menolak ID di luar allowlist; persetujuan lewat tombol inline berjalan dan tercatat dengan kanal asalnya.
  - Pairing perangkat berhasil lewat QR, token yang dicabut ditolak, dan request tanpa token atau dari origin lain ditolak.
  - Listener remote tidak terjangkau dari luar tailnet, dan Funnel tidak aktif.
  - UI dapat dipakai di viewport 375px.
- Repo web TasKU (`TaskuBuddyWebDevelopment`) tidak berubah sama sekali. Cek dengan `git status` di ketiga sub-repo.

## Keputusan pengembangan mandiri (diputuskan pemilik, 2026-10-19)
- **Otonomi:** tool berjalan otomatis setelah dibuat atau dipasang; verifikasi manusia terjadi sekali saat tool pertama kali dibuat.
  Perluasan izin tetap butuh persetujuan baru.
- **Sandbox:** Docker tersedia dan dipakai untuk menjalankan tool dan tes.
- **Penilai kelayakan:** Claude Code (non-interaktif) menilai tool dan pembaruan inti, dilengkapi gerbang deterministik. Codex tidak
  dibahas lebih jauh di dokumen ini.
- **Privasi:** pengiriman kode tool dan kode kandidat ke Claude diizinkan (file pengguna dan `works.db` tidak).
- **Docker:** Docker dengan backend WSL2.
- **Pembaruan Agent Core oleh agent:** diizinkan, dengan Claude sebagai penilai dan pemberi perbaikan. Supervisor dan jalur terlindungi
  tetap hanya berubah lewat commit manusia.

## Pertanyaan terbuka
- Uji kombinasi flag penilai baca-saja (`--bare`, `--tools`, `--disallowedTools`, `--permission-mode dontAsk`, `--json-schema`) pada
  versi Claude Code yang terpasang; `--permission-prompts` butuh v2.1.259+ dan `--restricted` v2.1.248+.
- Ukur waktu mulai kontainer dan biaya per penilaian agar pipeline tes tidak terlalu lambat atau mahal; tentukan `--max-budget-usd` dan
  `--max-turns` yang masuk akal.
- Cara menerapkan firewall keluar yang hanya mengizinkan `api.anthropic.com` di Docker WSL2 (iptables seperti dev container resmi, atau
  proxy allowlist).
- Daftar pasti jalur terlindungi dan perilaku saat diff menyentuhnya (tolak otomatis atau usulkan ke manusia).
- Pengaman putaran penilai-pemberi perbaikan: jumlah putaran maksimum, anggaran total per pembaruan, dan penanganan penilai yang
  terus menemukan masalah baru.
- Syarat layanan untuk pemanggilan otomatis ini belum ditinjau oleh pihak hukum; ringkasan di Fase 9 hanya dari dokumentasi publik.
- Status tes offline Fase 1a belum diverifikasi di dokumen ini; jalankan `run_offline_tests.py` sebelum menandai Fase 1a selesai.
- Kesiapan UI di layar HP belum diuji (hambatan #10).
- Revisi spesifikasi MCP mana yang didukung SDK Python `mcp` yang dipilih, dan apakah server MCP yang akan dipakai masih memakai versi lama.
- Kompatibilitas format skill OpenClaw dan format plugin Claude Code belum diverifikasi.
- Memori OpenClaw hanya diketahui dari sumber komunitas; baca dokumentasi resminya sebelum meniru desainnya.
- Lisensi dependensi pihak ketiga (misalnya Honcho) belum diperiksa.
