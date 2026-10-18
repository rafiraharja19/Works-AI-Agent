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

**Keputusan yang sudah diambil:**
- **Nama baru: "Works".** Semua elemen dan kata TasKU / TasKU Buddy di salinan diganti (lihat bagian *Rebranding*).
- Electron.
- Tanpa login.
- Monorepo terpisah.
- Web `/taskubuddy` tetap ada sebagai chat biasa dan tidak diubah.
- Model multi-provider (Groq, Gemini, OpenRouter, dan Ollama).
- Cakupan: file, terminal, browser, MCP, memori, dan belajar skill.

## Jawaban singkat
**POSSIBLE.** Dengan pemakaian pribadi tanpa login di monorepo terpisah, ini jalur paling sederhana:
- Tidak ada OAuth, CORS ke Render, kuota multi-pengguna, atau risiko merusak web yang sedang live.
- Backend Python dijalankan oleh Electron di laptopmu, dan tool lokal dijalankan langsung oleh backend itu.

Hambatan yang tersisa:
1. Backend terikat ke Gemini, jadi perlu lapisan multi-provider.
2. Belum ada tool lokal.
3. Pengamanan backend lokal.
4. Memori dan belajar skill masih dari nol.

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
| 1 | Terikat ke Gemini (`google.genai` dipakai di inti loop dan di sekitar 10 file tool) | `gemini_client.py`, `tools_*.py`, `artifact_tools.py`, `calc_tool.py` |
| 2 | `MAX_TOOL_ITERATIONS = 4`, tanpa endpoint stop, tanpa anggaran | `gemini_client.py:76` |
| 3 | Belum ada tool lokal maupun MCP client | `PAUSE_TOOL_NAMES` (`gemini_client.py:606`) |
| 4 | Hasil web search dan teks file tidak ditandai sebagai data (rawan prompt injection) | hanya `research/stages.py:512` yang menandainya |
| 5 | Persetujuan aksi baru ada untuk reminder | `tools_reminders.py` |
| 6 | Memori hanya preferensi; belum ada memori episodik atau skill | `account_memory.py` |
| 7 | UI chat terikat ke `@/lib/i18n` (68 impor), `useAuth`, `tasku-data`, `@/lib/compress`, dan link `/dashboard` | `use-tasku-chat.ts:3-7`, `chat-store.ts:18,32,46` |
| 8 | Pyodide dan artefak memuat dari CDN lewat iframe dengan `data:` URL | `python-runner.ts` |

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
   - Adapter: `GeminiAdapter` (dari kode yang ada) dan `OpenAICompatAdapter` (satu adapter untuk Groq, OpenRouter, Ollama, LM Studio, dan provider berbayar).
2. **Router per peran:**
   - Langkah agent → Groq.
   - Gambar, PDF, dan file → Gemini Flash.
   - Tugas ringan → Flash-Lite atau gpt-oss-20b.
   - Fallback otomatis saat 429, dan penghitung kuota per provider.
3. **Hitungannya:** satu tugas agent memakai sekitar 10–30 panggilan, jadi kira-kira 30–100 tugas per hari per provider. Cukup untuk pemakaian pribadi.
4. **Catatan:**
   - Tier gratis umumnya boleh memakai datamu untuk pelatihan model, jadi waspadai saat agent membaca file pribadi.
   - Untuk belajar skill, model berbayar murah bisa dipasang lewat adapter yang sama.

## Rencana bertahap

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
- Siapkan Python yang dibundel untuk dijalankan Electron (embeddable Python + uv, atau PyInstaller).

### Fase 1a: Lapisan data lokal (SQLite)
- Tulis `works_agent/store/` berisi `schema.sql`, runner migrasi bernomor, dan koneksi WAL.
  Skemanya diturunkan dari migrasi Supabase, tanpa `user_id`, RLS, maupun tabel khusus cloud.
- Port 11 RPC menjadi fungsi Python bertransaksi.
- Pindahkan sekitar 100 pemanggilan Supabase modul per modul, mulai dari `conversations.py` dan `pending_tool_calls.py`, lalu
  `chat_files.py` (dengan file disimpan di disk), `research/jobs.py`, dan seterusnya.
- Hapus `usage.py`, sweeper, `sweeper_lease.py`, dan dependency `supabase` dari `pyproject`.

### Fase 1b: Chat berjalan di desktop
- **Backend:**
  - `auth.py` dihapus; tidak ada user lagi.
  - Bind ke `127.0.0.1`, port acak, dan token per sesi.
  - `tools_rooms.py` dan bagian TasKU di `rag.py` dibuang.
- **Electron:** menyalakan backend, menunggu `/health`, memberikan port dan token lewat preload, dan mematikan backend saat aplikasi ditutup.
- **UI:**
  - Ganti i18n dengan kamus chat dan hapus `useAuth`.
  - `tasku-data` → panggilan ke backend.
  - Semua akses `supabase-js` (`conversations.ts`, `chat-store.ts`, Realtime) diganti endpoint dan SSE dari backend lokal.
    Package `@supabase/supabase-js` dihapus dari UI.
  - Pyodide dibundel lokal, dan CSP disesuaikan.

### Fase 2: Multi-provider model
- Abstraksi provider, konversi deklarasi tool `tools_*.py` ke JSON Schema, `OpenAICompatAdapter`, router per peran, fallback, dan penghitung kuota.
- Pause/resume `ask_user` menyimpan riwayat dalam format netral.
- Batas 4 langkah diganti anggaran (langkah, token, waktu), dan ada endpoint stop.

### Fase 3: Tool lokal dan izin
- Tool lokal:
  - **File:** dibatasi ke folder yang diizinkan, dan path dinormalisasi.
  - **Shell:** `subprocess` dengan timeout dan batas output.
  - **Browser:** Playwright dengan profil terpisah.
  - **MCP:** client dari SDK Python `mcp`.
- **Tingkat izin:**
  - Baca: otomatis.
  - Tulis: konfirmasi.
  - Shell, kirim, atau hapus: selalu konfirmasi.

  Persetujuan memakai ulang pola `ask_user` dan staged action.
- Log audit, tombol stop, dan semua keluaran tool ditandai sebagai data yang tidak tepercaya.

### Fase 4: Tugas panjang
- `agent_tasks` meniru pola job di `research/` (lease, checkpoint, cancel, anggaran), dengan UI daftar tugas dan notifikasi.

### Fase 5: Memori
- `agent_memories` (`sqlite-vec`): ekstraksi setelah tugas, pencarian semantik, disisipkan sebagai data, dan halaman untuk mengelolanya.

### Fase 6: Belajar skill
- Agent **mengusulkan** skill setelah tugas multi-langkah berhasil. Skill disimpan di `agent_skills` dengan versi dan penghitung sukses/gagal, lalu dimuat lewat pencarian semantik.
- **Pengaman wajib:**
  - Skill harus kamu setujui.
  - Skill tidak pernah menambah izin.
  - Skill tidak boleh berisi rahasia.
  - Setiap skill mencatat asalnya.

## Verifikasi
- **Fase 0:**
  - `pnpm install` dan `uv sync` berhasil.
  - `run_offline_tests.py` di `services/agent` lulus sebelum ada perubahan, sebagai baseline salinan.
- **Fase 1a:**
  - Test offline lulus dengan SQLite `:memory:`, termasuk test baru untuk 11 fungsi pengganti RPC (klaim ganda pending tool call ditolak, tree path benar).
  - `rg -i supabase services/agent` bersih.
- **Fase 1b:**
  - Desktop menyala, backend lokal hidup, dan chat, streaming, upload, serta Pyodide berjalan.
  - Chat tetap terlihat setelah aplikasi ditutup dan dibuka lagi.
  - Riwayat bisa dibuka saat Wi-Fi mati.
  - Request tanpa token atau dari origin lain ditolak.
  - Test offline tetap lulus.
- **Fase 2:**
  - Test dengan provider palsu: fallback saat 429, konversi skema, dan pause/resume dalam format netral.
  - Satu tugas multi-langkah nyata di Groq dan di Gemini.
- **Fase 3:**
  - Skenario baca folder → ringkas → tulis file dengan izin.
  - Folder di luar izin ditolak, dan shell tanpa persetujuan tidak dijalankan.
- **Fase 5–6:**
  - Memori yang dihapus tidak muncul lagi.
  - Skill dipakai ulang pada tugas serupa.
  - Skill dari konten berbahaya tidak aktif tanpa persetujuan.
- Repo web TasKU (`TaskuBuddyWebDevelopment`) tidak berubah sama sekali. Cek dengan `git status` di ketiga sub-repo.
