# Rencana Works

Satu-satunya sumber **status dan tugas**. Alasan keputusan dan arsitektur ada di [ARCHITECTURE.md](ARCHITECTURE.md). Isi `docs/history/` adalah arsip: jangan dipakai sebagai instruksi.

## Aturan kerja
- Satu fakta di satu tempat; dokumen lain cukup menautkan. Status hanya di tabel di bawah.
- Satu fase = satu branch `fase-N-slug`, commit per modul. Push dan merge hanya dengan izin pemilik.
- Mulai tiap fase dengan **Audit** miliknya (baca-saja, hasilnya dicatat di commit/PR), lalu **Isi**. Jangan mengerjakan yang ada di **Tidak termasuk**.
- Baca hanya dokumen di baris **Baca** fase itu.
- Nama yang belum ada di repo ditandai *(baru)*. Path lain di dokumen ini ada di repo.
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Repo TasKU (`D:\VSCode\TaskuBuddyWebDevelopment`) dan Supabase MCP tidak disentuh. File Python LF.

**Gerbang global** (berlaku di setiap fase, tidak diulang di bawah):
1. `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` → 0 gagal. Wajib memakai `.venv` proyek (Python sistem tidak punya `sqlite_vec`/`mcp` dan menghasilkan kegagalan palsu); uji loopback HTTP butuh `NO_PROXY=127.0.0.1,localhost`.
2. `rg -i supabase` dan `rg -i tasku` hanya menemukan `docs/history`, `docs/reference`, `docs/PROVENANCE.md`, dan dokumen backend lama yang berbanner sejarah.
3. Ada test untuk perilaku baru (SQLite `:memory:` sungguhan atau provider palsu, bukan mock tipis).

**Glosarium:** *fase* = satuan kerja di tabel; *gerbang* = syarat selesai; *tugas* = baris `agent_tasks` *(baru)*; *event* = baris `agent_events` *(baru)*; *kanal* = desktop / web-remote / telegram; *persetujuan* = jawaban pemilik atas aksi berisiko; *`Executor`* = antarmuka eksekusi host/Docker; *kandidat* = tool atau kode inti yang belum lolos pipeline.

## Tabel fase
| Fase | Status | Lapisan | Isi ringkas | Bergantung | Gerbang khusus |
|---|---|---|---|---|---|
| 0 | Selesai | Dasar | Monorepo, salinan, rebranding | — | — |
| 1a | Selesai | Dasar | `services/agent/store/` SQLite, 14 fungsi RPC, Supabase dihapus | 0 | 1866 test lulus |
| 1b | Selesai | Dasar | Kunci backend + sisa 1a | 1a | Lihat 1b |
| 2 | Selesai backend (sisa: lihat Sisa terbuka) | Inti | Provider netral | 1b | Lihat 2 |
| 3 | Selesai backend (sisa: lihat Sisa terbuka) | Inti | Run Manager, event, channel layer | 2 | Lihat 3 |
| 4 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | Izin, audit, `Executor`, tool lokal, MCP | 3 | Lihat 4 |
| 5 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | Cron, subagent, notifikasi | 4 | Lihat 5 |
| 6 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | FTS5 dan memori vektor | 3 | Lihat 6 |
| 7 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | Skill agentskills.io | 4, 6 | Lihat 7 |
| 8 | Selesai (B7 Docker dan B8 beban menyusul) | Permukaan | UI lepas cloud, Electron | 7 (5 untuk halaman tugas) | Lihat 8 (sub-fase 8a–8f) |
| 9 | Belum | Pengawasan | Supervisor, pengembangan mandiri | 8 | [design/self-improvement.md](design/self-improvement.md) bagian 9 |
| 10 | Selesai (uji nyata dengan bot Telegram dan tailnet sungguhan menyusul) | Permukaan | Telegram dan Tailscale | 8 | Lihat 10 |
| 11 | Belum | Permukaan | Plugin sebagai paket | 7 | Lihat 11 |

Urutan: dasar (data, kunci) → inti (provider, runtime) → kemampuan → permukaan (UI, kanal). Run Manager (3) sebelum tool (4) agar perintah shell tidak putus saat klien putus; UI (8) setelah API stabil agar tidak dikerjakan dua kali. Konsekuensi: belum ada UI yang bisa dipakai sampai Fase 8; fase 2–7 diuji lewat test API dan klien uji CLI.
Fase 5 dan 6 tidak saling bergantung; urutan keduanya bebas setelah Fase 4 (6 hanya butuh 3).

## Urutan berikutnya
**Keputusan pemilik (2026-10-20):** (1) merge ke `main` **cepat**: setelah suite offline hijau + B0 + B1, uji nyata lain di `main` lewat cabang `fix-*`; (2) uji nyata B2–B8 **tidak** lewat skrip sementara, tetapi menjadi gerbang sub-fase 8 yang memakai fiturnya (sekali uji, lewat UI); (3) UI desktop = **SPA statis** (fungsi server TanStack Start dihapus, semua data lewat FastAPI lokal); (4) teks UI **bahasa Inggris saja**, i18n dihapus (bisa ditambah lagi nanti); pesan galat backend tetap seperti sekarang.
**Aturan cabang:** setelah A5 semua pekerjaan (termasuk side chat) bercabang dari `main`; tidak ada lagi cabang bertumpuk di atas cabang fase lain.

**Tahap A: konsolidasi backend** (satu cabang `integrasi-fase-1-7`; tiap push/merge atas izin pemilik)
| # | Langkah | Gerbang |
|---|---|---|
| A1 | Fast-forward `fase-5c-subagent-aman` ke `integrasi-fase-1-7` | suite penuh hijau |
| A2 (selesai) | Rapikan dokumen: status Fase 2–7 di tabel (sisa yang tersisa dipindah ke fase pemiliknya), hapus nama cabang dari baris **Status**, catat bahwa test wajib memakai `services/agent/.venv` (Python sistem tidak punya `sqlite_vec`/`mcp`) | tabel tanpa "Sebagian" yang tak jelas; `test_docs_sync` hijau |
| A3 (selesai: `test_migration_upgrade.py`, 6 test; belum ada `works.db` nyata di mesin ini, jadi uji salinan nyata dilakukan pemilik bila ada) | B0 sebagai test permanen: fixture DB skema 1a → migrasi 0002–0010 tanpa kehilangan data; lalu sekali pada salinan `works.db` nyata pemilik | versi 10, jumlah data sama, `integrity_check` ok |
| A4 (selesai 2026-10-21: Groq `openai/gpt-oss-120b` dan Gemini `gemini-3.1-flash-lite`, 5/5 OK masing-masing; fallback 429 teruji lewat provider palsu di test offline, bukan lewat jaringan) | B1: `scripts/manual/live_providers.py` untuk Gemini dan Groq (kunci lewat variabel lingkungan) | chat, tool call, fallback utuh |
| A5 | PR `integrasi-fase-1-7` → `main` (merge commit, bukan squash), tag `v0.1-backend`; hapus cabang/worktree lama atas izin | `main` = backend Fase 1–7 |

**Sisa terbuka** (satu-satunya daftar; dipindahkan dari baris Status tiap fase). Kolom Pemilik = tempat item dikerjakan; "tunda" = tidak dikerjakan sampai pemilik memintanya.
| Dari | Item | Pemilik |
|---|---|---|
| 2 | ~~unggah file Gemini, gambar, TTS memakai SDK langsung~~ audit 2026-10-21: unggah file tidak memakai SDK (lokal); hanya gambar AI dan TTS yang Gemini-saja (`generate_image`, `generate_speech`), tanpa padanan di provider lain, jadi adapter netral hanya menambah lapisan tanpa implementasi kedua | tunda (sampai ada provider kedua untuk gambar/TTS) |
| 3 | ~~anggaran token per tugas (umum, di luar batas subagent)~~ selesai (8-API-2: `/api/settings/budget`) | UI di 8c |
| 3 | `request_approval` aksi staged (`/api/chat/action-response`) lewat channel layer | Fase 10 (butuh kanal Telegram) |
| 3 | tugas riset belum lewat Run Manager: audit 2026-10-21: riset mendalam mati bawaan (`AI_DEEP_RESEARCH=off`), belum punya UI, dan worker-nya sudah tahan restart sendiri (lease + fence); memindahkannya hanya menulis ulang kode yang tidak dipakai | tunda (sampai riset dihidupkan dan diberi UI) |
| 4 | spike Docker nyata (`DockerExecutor` baru diuji dengan runner palsu). **Skrip uji sudah siap** (`services/agent/scripts/manual/live_docker.py`, 17 pemeriksaan: jaringan, read-only, non-root, capability, memori, pids, ro/rw, batas waktu, socket, pemotongan keluaran); **belum dijalankan**: mesin ini hanya punya CLI Docker, tanpa Docker Desktop/daemon (koreksi: klaim sebelumnya "daemon terdeteksi" keliru, yang terbaca hanya versi klien) | B7: jalankan skrip setelah Docker Desktop atau Docker Engine di WSL2 terpasang |
| 4 | ~~aksi staged lama belum memakai `audit_log`~~ selesai (8-API-2) | — |
| 4 | tool browser lewat server MCP Playwright (belum dipasang) | tunda |
| 4 | OAuth MCP jarak jauh | tunda |
| 4, 5, 6, 7 | UI persetujuan/folder/MCP, jadwal, subagent, memori, skill | 8c, 8d, 8e |
| 5 | ~~notifikasi OS dan autostart~~ selesai (8f) | — |
| 6 | ~~penyisipan otomatis memori ke prompt~~ selesai (`agent_memory.recall_block`, kata bermakna bersama; jalur vektor hanya bila `WORKS_MEMORY_MAX_DISTANCE` diisi). Ambang vektor default belum dikalibrasi (butuh embedding nyata) | B5 |
| 7 | pencarian semantik skill untuk koleksi besar | tunda |
| 7 | aktivasi skill otomatis | Fase 9 |

**Tahap B: Fase 8** (lihat bagian Fase 8). **Tahap C:** Fase 9, 10 setelah 8; Fase 11 hanya butuh 7, jadi boleh dikerjakan (backend saja) paralel dengan Fase 8 bila ada kapasitas.

## Fase 1b: Kunci backend dan sisa 1a
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 3–4; `services/agent/docs/database.md`.
**Audit:** daftar semua rute (`rg "@router\.|@app\." services/agent`) dan model ancaman singkat (siapa yang bisa memanggil backend: situs web di browser, proses lokal lain).
**Isi:**
- Bind hanya `127.0.0.1`; hapus pilihan `0.0.0.0` berbasis `RENDER` di `services/agent/main.py:189-190`; hapus logika `RENDER`/`APP_ENV` lain yang tersisa.
- Token acak per sesi (dari env/argumen yang diberikan peluncur), wajib di setiap rute kecuali `/health`; pemeriksaan `Origin`; sesuaikan `CORS_ALLOWED_ORIGINS` di `config.py`. Port acak dipilih peluncur.
- Rute `/api/files/...` untuk menyajikan lampiran dan gambar AI dari `files_dir` (memakai `blob_path` yang menolak traversal).
- Kode mati `works_data` / `RouteResult.needs_works_data` dan seluruh parameter `user_id` / `current_user` sudah dihapus (Fase 2, branch `fase-2-provider-netral`); kohort canary per-pengguna di `rollout.py` disederhanakan menjadi `off`/`all`; HMAC `file_uri_tokens` tidak lagi memuat pengguna.
- **Dialihkan:** penghapusan parameter `user_id` (±230 acuan di 28 file produksi, 73 di 25 file test; termasuk kohort canary `rollout.py` dan HMAC `file_uri_tokens.py`) dikerjakan di Fase 2 dan 3 pada modul yang memang disentuh di sana (Fase 2: modul Gemini; Fase 3: `chat_pipeline`, `routers/*`), bukan sebagai sapuan terpisah yang akan disentuh dua kali. Fase 3 selesai dengan `rg user_id` hanya di kolom/skema.
- `store/maintenance.py`: penyapu blob yatim (jalan saat start) dan `backup_database` (`VACUUM INTO`); tombol backup di Fase 8.
**Tidak termasuk:** UI, Electron, provider, runtime tugas.
**Gerbang:** request tanpa token atau dari origin asing → 401/403; `python main.py` tidak pernah bind ke `0.0.0.0`; `blob_path` menolak `..`; file backup bisa dibuka dan lolos `PRAGMA integrity_check`. Test: `test_local_access.py`, `test_files_route.py`, `test_store_maintenance.py`.
Catatan: tidak perlu `pyproject.toml`; dependensi tetap di `requirements.lock` (uv pip).

## Fase 2: Provider netral
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 6.
**Audit:** peta ±23 modul non-tes yang mengimpor `google.genai` / `gemini_client` / `app_state` (`rg -l "google.genai|gemini_client|app_state" services/agent --glob '!test_*'`), lengkap dengan fungsi yang dipanggil. Cek lisensi/dukungan Python 3.14 bila mempertimbangkan LiteLLM.
**Isi:**
- Antarmuka provider, format pesan netral, tool → JSON Schema.
- Tiga adapter; `GeminiAdapter` dulu (dari kode yang ada), lalu OpenAI-compat, lalu Anthropic.
- Provider sebagai data *(tabel baru lewat migrasi `0002`+)*: `base_url`, referensi kunci, model, kemampuan; menggantikan `model_registry.py`.
- Router per peran, fallback 429, penghitung kuota.
- Pause/resume `ask_user` (`pending_tool_calls`) menyimpan riwayat format netral.
- Pindahkan modul Gemini satu per satu; tiap modul lulus test-nya dulu.
- Tinjau persona prompt (masih asisten mahasiswa) → agent pribadi umum; hash prompt di `evaluation/prompt_target.json` ikut diperbarui.
**Tidak termasuk:** endpoint stop dan penegakan anggaran (Fase 3); `MAX_TOOL_ITERATIONS` dibiarkan.
**Status:** selesai: tipe/pesan/tool netral, `GeminiAdapter`, `OpenAICompatAdapter`, `AnthropicAdapter`, loop agentik dan pause/resume netral, pemanggil one-shot (`generate_once`), tabel provider + `provider_router.py` (kuota harian, fallback lintas provider). Sudah juga: `apply_role_override` (opt-in lewat `role_routes` peran `agent_step`, dipasang di `stream_response`), `resume_guard` menerima model terdaftar, `app_state` dihapus. Persona agent AI serbaguna (`PROMPT_TARGET_VERSION` `phase3-2.7.4`); `user_id` dan `works_data` dihapus. Uji nyata 2026-10-20 dengan `scripts/manual/live_providers.py` (Groq `openai/gpt-oss-120b` dan Gemini `gemini-3.1-flash-lite`: generate, stream, tool call, keluaran terstruktur, semua OK). Rincian: `services/agent/docs/providers.md`.
**Gerbang:** provider palsu: fallback saat 429, konversi skema, resume netral; satu tugas multi-langkah nyata di Groq dan di Gemini.

## Fase 3: Run Manager, event, channel layer
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 4.
**Audit:** titik di mana loop agent terikat generator SSE (`chat_pipeline/stream_response.py:434,753,757`, `chat_pipeline/resume_response.py:146,331,335`) dan pola lease/checkpoint di `research/` + `store/rpc.py`.
**Isi:**
- Tabel `agent_tasks`, `agent_events` *(baru)*; Run Manager meniru `research/` (lease, checkpoint, cancel).
- Langganan SSE dengan `Last-Event-ID`; adaptor agar format SSE v1/v2 yang dipakai UI tetap sama.
- Endpoint stop; penegakan anggaran langkah/token/waktu menggantikan `MAX_TOOL_ITERATIONS = 4` (`gemini_client.py:76`).
- Channel layer (`receive_message`, `send_event`, `request_approval`) dengan kanal `desktop`; persetujuan memakai ulang `pending_tool_calls` + `ActionArtifact`.
- Klien uji CLI *(baru)* untuk memverifikasi runtime tanpa UI.
**Tidak termasuk:** tool lokal, izin berlapis, kanal lain.
**Status:** selesai: `run_manager.py` (tugas lepas dari HTTP, log event memori + `agent_events`, `Last-Event-ID`, stop, anggaran waktu, incognito hanya memori, tandai `interrupted` saat start), `channels.py` (`Principal`, `ChannelLayer`), `routers/tasks.py`, `scripts/works_cli.py`, anggaran langkah `AGENT_MAX_TOOL_STEPS`. Rincian: `services/agent/docs/run-manager.md`.
**Gerbang:** klien diputus saat tugas jalan → tugas selesai, sambung ulang menerima semua event; stop dan anggaran habis menghasilkan status jelas; test chat lama tetap lulus.

## Fase 4: Izin, audit, `Executor`, tool lokal, MCP
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 5.
**Audit:** pilih versi SDK Python `mcp` (dukung spesifikasi lama dan 2026-07-28); spike `docker run --rm --network none` di WSL2; cek Playwright di Windows.
**Isi:**
- Tabel `audit_log`, `mcp_servers` *(baru)*; tingkat izin baca/tulis/shell per kanal; pemakaian ulang pola `ask_user` dan staged action.
- `Executor` host dan Docker (pengerasan sesuai ARCHITECTURE bagian 5).
- Tool file (folder diizinkan, path dinormalisasi), shell (timeout, batas output), browser (Playwright, profil terpisah).
- MCP client: stdio + Streamable HTTP, persetujuan pemasangan, environment minimal.
- Penandaan data tidak tepercaya untuk keluaran tool, hasil web search, dan teks file (hanya `research/stages.py:512` yang melakukannya sekarang).
**Tidak termasuk:** cron, subagent, skill, OAuth MCP jarak jauh.
**Status:** selesai: `permissions.py` + `allowed_folders`, `audit_log` append-only, `executor.py` (host + Docker dengan argv dikeraskan), `tools_local.py` (`list_dir`/`read_file` otomatis; `write_file`/`run_shell` lewat kartu persetujuan yang memakai jeda `ask_user_question`), `mcp_manager.py` (stdio + Streamable HTTP, persetujuan pemasangan, env minimal, `mcp_call` lewat persetujuan), `untrusted.py`, `routers/admin.py`. Rincian: `services/agent/docs/tools-and-permissions.md`.
**Gerbang:** folder di luar izin ditolak; shell tanpa persetujuan tidak jalan; kontainer tanpa jaringan, non-root, tanpa Docker socket; MCP yang ditolak tidak muncul di agent; instruksi di dalam hasil web tidak memicu tool; persetujuan dicatat dengan kanalnya.

## Fase 5: Cron, subagent, notifikasi
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 4–5.
**Audit:** kebutuhan jadwal nyata pemilik (hanya jadwal yang dipakai yang dibangun).
**Isi:** `agent_tasks` terjadwal dengan batas model/tool per job; subagent terisolasi dengan anggaran dan izin sendiri; notifikasi selesai/gagal/menunggu persetujuan lewat channel layer.
**Tidak termasuk:** kanal baru (Fase 10).
**Keputusan pemilik (2026-10-21):** tugas terjadwal diatur pengguna lewat UI (tambah, ubah, hapus, jeda, jalankan sekarang), tidak tertanam di kode; tujuan notifikasi dipilih per tugas; agent hidup otomatis di latar belakang saat laptop menyala (Electron: startup Windows + tray, **dimajukan dari Fase 10 ke Fase 8**).
**Status:** selesai backend tugas terjadwal: `schedule.py` (once/interval/daily/weekly/cron), `scheduler.py` (tick, catch-up, anti-tumpuk, eksekusi lewat channel layer kanal `scheduler`, hasil `needs_approval` tanpa eksekusi otomatis), `notifier.py` (kanal + kejadian pilihan pengguna), `routers/schedule.py`, migrasi `0007`. Rincian: `services/agent/docs/scheduler.md`.
**Status subagent:** selesai backend subagent paralel: tool `delegate`, profil + checklist tool + pengaturan global yang dapat diubah lewat API (profil bawaan Peneliti/Peringkas bisa diubah, dihapus, diduplikasi, di-reset), izin ≤ induk, tindakan berisiko → `needs_approval` ke induk, maks 3 paralel, model murah (peran `subagent` → `light`), tanpa artifact/diagram.
**Status pengerasan subagent:** peringatan GUI untuk kombinasi tool baca-lokal + `web_search` (tidak memblokir; `warnings` pada profil dan `GET /api/subagents/tool-warnings`); tindakan berisiko oleh subagent kini dikembalikan sebagai `proposed_action` + temuan, dan **agent utama yang melaksanakannya** setelah persetujuan; pagar biaya token `max_tokens_per_subagent`/`max_tokens_per_task` (default 0 = tanpa batas untuk pengujian; GUI di 8c). Urutan merge dan rencana uji: [design/merge-dan-uji.md](design/merge-dan-uji.md).
**Status rahasia (8c-0):** `secret_store.py` + `/api/secrets` + migrasi 0010: API key Gemini/Groq/Anthropic/Tavily (dan token MCP lewat `secret:nama`) dapat diganti dari GUI tanpa restart; master key di Windows Credential Manager; GUI menang atas `.env`; `backup_database` tidak membawa nilai rahasia. Rincian: `services/agent/docs/secrets.md`.
**Status integrasi:** gabungan fase 5/5b dengan 7. `capabilities.gather` ikut menawarkan `delegate`; subagent boleh memakai `use_skill` (read-only, ≤ induk) dan memuat isi skill profilnya (`skills`, hanya skill aktif dan utuh hash-nya) ke instruksi tanpa menambah izin; `propose_skill` terkunci. Runner migrasi kini mengisi celah nomor lewat `schema_migrations` (0006 skill terlambat bergabung setelah 0007/0008). Test: `test_integration_5_7.py`. Rincian: `services/agent/docs/subagents.md`.
**Gerbang:** job jalan setelah backend restart; subagent tidak bisa melebihi izin induk dan berhenti saat anggaran habis.

## Fase 6: FTS5 dan memori
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 3 dan 7.
**Audit:** `sqlite-vec` di Python 3.14/Windows (wheel tersedia?); model embedding lewat provider Fase 2; cara memori Hermes (README resmi).
**Isi:**
- Tabel virtual `messages_fts` *(baru)* — satu tabel untuk pencarian pesan di UI (`search_messages`) **dan** pencarian sesi lama oleh agent.
- `agent_memories` *(baru)* dengan `sqlite-vec`: ekstraksi setelah tugas, pencarian semantik, disisipkan sebagai data. `account_memory.py` tetap untuk preferensi.
**Tidak termasuk:** halaman UI (Fase 8), skill.
**Status:** selesai: `messages_fts` + `GET /api/search`, `agent_memory.py` (FTS + sqlite-vec 0.1.9 + RRF, dedupe, hapus total), embedding lewat provider (`gemini-embedding-001`, 768 dim; diverifikasi live: kueri tanpa kata yang sama menemukan memori yang benar), `tools_memory.py`, `memory_extract.py` (opt-in), `/api/memories*`. Rincian: `services/agent/docs/memory.md`.
**Gerbang:** memori yang dihapus tidak muncul lagi; pencarian pesan menemukan teks yang benar dan tidak membocorkan percakapan terhapus.

## Fase 7: Skill agentskills.io
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 5 dan 7; spesifikasi agentskills.io.
**Audit:** validator `skills-ref` (pakai atau tiru), kompatibilitas alias nama tool dari Claude Code.
**Isi:**
- Folder `%APPDATA%\Works\skills\<nama>\SKILL.md` sebagai sumber kebenaran; `agent_skills` *(baru)* hanya indeks (versi, hash, asal, status, penghitung, embedding).
- Frontmatter: `name` ≤64 huruf kecil/tanda hubung sama dengan nama folder, `description` ≤1.024; field tak dikenal dibiarkan di `metadata`.
- Progressive disclosure: nama+deskripsi di prompt, tool `use_skill` memuat isi; `scripts/` hanya lewat tool shell dengan izin biasa.
- Agent mengusulkan skill setelah tugas multi-langkah; **setiap skill baru wajib disetujui**.
- Pasang dari folder/zip/URL git; pembaruan menampilkan diff dan butuh persetujuan; versi lama disimpan; tabel alias tool; pindai rahasia; catat asal+hash. Tidak menarik otomatis dari marketplace.
**Tidak termasuk:** aktivasi otomatis (Fase 9), plugin.
**Status:** selesai: `skill_format.py` (validator sesuai spesifikasi agentskills.io + keamanan), `skills_store.py` (antrean persetujuan, pasang folder/zip/git, diff, versi + rollback, cek integritas hash), `tools_skills.py` (`use_skill`, `propose_skill` maks 3/tugas, `report_skill_outcome`), `capabilities.py` (kemampuan dinamis dikumpulkan di thread), `routers/skills.py`; daftar skill masuk prompt. Rincian: `services/agent/docs/skills.md`.
**Gerbang:** skill valid terpasang, tidak valid ditolak; `allowed-tools` tidak menambah izin; pembaruan menampilkan diff.

## Fase 8: UI lepas cloud dan Electron
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 2–4.
**Audit 8a (selesai 2026-10-21):** hasil dan peta akses data di [design/audit-8a.md](design/audit-8a.md). Temuan: `apps/ui` belum punya kerangka build (tanpa `vite.config.ts`, `index.html`, entry, router; `vite build` gagal), 22 berkas masih menyentuh supabase/`useAuth`, 79 impor i18n, dan **seluruh data utama (percakapan, pesan, dst.) dibaca lewat Supabase, bukan REST backend**. Masih terbuka di awal 8f: cara membundel Python (embeddable Python + uv, atau PyInstaller).
**Keputusan pemilik (2026-10-21):** 8-API dipecah dua (di bawah); modul warisan agenda kelas (`reminders`/`reminder_completions` cloud, `task_submissions`, `profiles`, `user_roles`) dan Google Drive/Picker **dibuang**; hanya pengingat pribadi lokal (`personal_reminders`) dipertahankan.
**Tidak termasuk (seluruh Fase 8):** Telegram, Tailscale, pairing, keep-awake (Fase 10); terjemahan pesan galat backend.
**Pembagian:** tiap sub-fase = satu cabang `fase-8x-slug` dari `main`, satu PR kecil, bisa dijalankan dan diaudit sendiri. Aturan: (1) **hanya 8-API-1 dan 8-API-2 yang mengubah backend**; sub-fase UI yang menemukan kekurangan endpoint mencatatnya ke 8-API, bukan menambal sendiri; (2) tiap sub-fase UI diakhiri uji manual di 375px dan 1280px; (3) halaman baru memakai komponen bersama dari 8a; (4) teks UI bahasa Inggris, langsung di komponen (tanpa i18n).

| Sub | Isi | Bergantung | Paralel dengan | Gerbang (bukti) |
|---|---|---|---|---|
| 8a Fondasi | **Buat kerangka SPA** (Vite + React + TanStack Router file-based tanpa TanStack Start: `vite.config.ts`, `index.html`, entry, router, skrip `build`/`dev`); typecheck bersih; klien API tunggal (base URL + token sesi, tangani 401/putus); lepas `supabase-js`/`useAuth`/`_authenticated`/i18n (teks Inggris)/`tasku-data`/`compress`/modul warisan/Google; ganti akses data per modul sejalan dengan tersedianya route 8-API-1; layout dasar 375px; halaman health; **smoke Electron minimal** (memuat build statis dengan CSP ketat, tanpa bundel Python) | A5 (selesai) | 8-API-1, 8-API-2 | `vite build` bersih tanpa server Node; `rg -i "supabase\|useAuth\|_authenticated" apps/ui` kosong; UI tampil di browser terhadap backend lokal (Electron minimal dipindah ke 8f) |
| 8-API-1 | **Backend saja, data chat:** REST percakapan (list/terbaru/cari judul/arsip satu dan semua/buat/ubah nama/pin/unread/hapus), pesan (list, hapus mulai dari titik, jalur aktif), `pending_tool_calls`, catatan penjelasan, keputusan aksi (baca), umpan balik respons (migrasi 0011), kejadian visual (migrasi atau dibuang), pengingat pribadi; lampiran lewat `/api/files`; semua dengan test dan docs sinkron | A5 (selesai) | 8a (modul per modul) | test baru hijau; `test_route_inventory` + `docs/api-endpoints.md` sinkron; tiap route ada padanan di daftar [design/audit-8a.md](design/audit-8a.md) bagian 4 |
| 8-API-2 | **Backend saja, pengaturan:** CRUD provider/model/peran (di atas `provider_router.py`), route backup (di atas `store/maintenance.py`), anggaran token per tugas, aksi staged lama ke `audit_log` | A5 (selesai) | 8a | test baru hijau; docs sinkron |
| 8b Chat | Percakapan, streaming SSE (`Last-Event-ID`, sambung ulang), stop, upload, gambar AI lewat `/api/files`, kartu persetujuan (`ask_user_question`), Pyodide lokal + CSP | 8a, 8-API-1 | — | chat, stream, upload, persetujuan jalan; sambung ulang tanpa event hilang; riwayat terbuka offline; **uji nyata B2 (subagent paralel) dan B3 (persetujuan lintas subagent)** |
| 8c Pengaturan | Provider/model/peran, kunci API (`/api/secrets`), izin folder, server MCP, subagent (profil, checklist + peringatan, paralel, pagar token), preferensi | 8b | 8d, 8e | semua nilai diubah dan dibaca ulang; peringatan `read_and_outbound` tampil; batas token 0 = tanpa batas jelas; **B6 keamanan** |
| 8d Tugas | Daftar tugas agent, tugas terjadwal (tambah/ubah/hapus/jeda/jalankan sekarang, tujuan notifikasi), riwayat subagent, log audit | 8b | 8c, 8e | stop tugas berfungsi; **B4: job dari UI jalan setelah restart** |
| 8e Pengetahuan | Memori (cari/hapus), skill (antrean, diff, rollback), pencarian pesan, backup | 8b | 8c, 8d | file backup bisa dibuka; **B5: memori dan skill nyata** |
| 8f Desktop | **Rencana lengkap: [design/8f-desktop.md](design/8f-desktop.md).** Electron (`apps/desktop`): backend + `/health`, port+token lewat preload, Python dibundel, CSP ketat + Pyodide lokal, tray dengan **Close window** (tetap jalan) dan **Quit** (hentikan semua), autostart opt-in dan notifikasi OS dengan GUI Settings > Desktop, pengemasan NSIS | 8a–8e | — | instalasi bersih menjalankan chat tanpa terminal; renderer tidak memegang API key; backend mati saat aplikasi ditutup; **B7 Docker** (bila daemon hidup) dan **B8 beban** |

**Status 8-API-1 (selesai backend):** REST percakapan dan pesan (`/api/conversations*`), pertanyaan tertunda, catatan penjelasan, keputusan aksi, umpan balik respons (migrasi 0011), dan pengingat pribadi (`/api/reminders*`); lampiran lewat `/api/files`, pencarian pesan lewat `/api/search`. **Kejadian visual (`visual_events`) dibuang**: telemetri ke diri sendiri tidak berguna di aplikasi lokal; 8a menghapus `visual-events.ts`.
**Status 8-API-2 (selesai backend):** provider/model/peran (`/api/providers*`, `/api/models*`, `/api/roles*`; rahasia tidak dikembalikan), backup (`/api/backups*`, tujuan tetap), anggaran token per tugas (migrasi 0012, `/api/settings/budget`; loop tool berhenti saat token yang dilaporkan provider mencapai batas), dan keputusan aksi tercatat di `audit_log`. Daftar rute: `services/agent/docs/api-endpoints.md`.
**Status 8a (selesai):** `apps/ui` adalah SPA statis tanpa server Node dan tanpa Supabase: Vite + TanStack Router (hash history), `npm run dev|build|typecheck|test` di `apps/ui` (build ±4 dtk, typecheck 0 galat, 10 test vitest). Seluruh akses data lewat klien API tunggal `src/lib/api.ts` (alamat + token dari `window.works` Electron atau localStorage mode dev; token tidak ikut build) ke REST 8-API-1: percakapan, pesan, jalur cabang, lampiran (`/api/chat-files/{id}/content`), gambar AI (`/api/files`), catatan penjelasan, keputusan aksi, umpan balik; realtime Supabase diganti polling 4 dtk. Dihapus: auth/profil/bootstrap/fungsi server, agenda kelas (pengingat cloud, penyelesaian, `!tugas`), `visual-events`, Google Drive/Picker, kamus Indonesia (UI hanya Inggris; `lib/i18n.tsx` kini kamus satu bahasa, 651 kunci tak terpakai dibuang), tautan ke halaman lama. **Dipertahankan:** kompresi lampiran sisi klien (`compress.ts`, `chat-compress.ts`; hanya halaman alat kompres yang dibuang). Terverifikasi di browser terhadap backend nyata: kirim pesan, jawaban Gemini tampil, riwayat termuat ulang setelah reload. Temuan penting: backend menambah baris `id:` pada frame SSE sejak Fase 3 dan parser UI lama membuangnya; parser diperbaiki dan diuji. **Belum:** tata letak 375px belum diuji (panel browser tersembunyi); smoke Electron minimal dan CSP ketat (butuh `apps/desktop`) dipindah ke awal 8f; teks "server is waking up" (sisa hosting gratis) dan sebagian salinan kampus di UI chat perlu dibersihkan saat 8b.
**Status 8b (selesai, diuji di browser terhadap backend nyata):** (1) **Stop sungguhan**: UI sebelumnya hanya `abort()` fetch, padahal Run Manager melepas tugas dari koneksi HTTP, jadi jawaban dan tool tetap berjalan di backend; kini `X-Task-Id` dibaca (CORS `expose_headers` ditambah) dan tombol stop memanggil `POST /api/tasks/{id}/stop` (terbukti: status tugas `cancelled`). (2) **Sambung ulang SSE**: stream yang putus sebelum frame penutup disambung ke `/api/tasks/{id}/events?after=<id terakhir>` (maks 6 percobaan, jeda bertahap) tanpa kehilangan frame; 15 test vitest. (3) Upload lampiran (jawaban model memuat isi berkas), kartu persetujuan (pengingat dibuat setelah Approve; `audit_log` mencatat `action:personal_reminder.create executed user`), dan riwayat setelah reload berjalan. (4) Layout 375px: root layout kini tinggi tetap sehingga composer menempel di bawah dan daftar pesan menggulir sendiri; tanpa overflow horizontal; tautan navigasi 44px. (5) Teks "server is waking up", kategori agenda kampus (diganti kategori pengingat pribadi), dan perintah slash kelas dibuang; ukuran berkas tampil dengan satuan benar. (6) Python (Pyodide + numpy) berjalan di browser lewat CDN resmi; inti lokal (`npm run prepare:pyodide` ke `public/pyodide`, wheel tetap dari CDN lewat berkas lock yang ditulis ulang) dipakai hanya saat `window.works` ada.
**Status 8c (selesai, diuji di browser terhadap backend nyata):** halaman `/settings` (tab di `?section=`): *Models* (provider, model, peran dengan urutan fallback), *API keys* (simpan/uji/hapus; nilai tidak pernah ditampilkan, hanya 4 karakter terakhir), *Folders & MCP* (izin folder; daftarkan server MCP, setujui dengan konfirmasi yang menampilkan perintah yang akan dijalankan, tolak, hapus; nilai env mentah ditolak, hanya referensi `secret:`/`env:`), *Subagents* (pengaturan, profil, checklist tool dengan peringatan langsung `read_and_outbound`, batas token), *Budget & backups* (anggaran token per tugas; buat/hapus backup). Semua alur diuji lewat UI: tambah provider+model, atur peran, simpan/hapus kunci, izinkan folder, daftar+hapus server MCP, buat profil berisiko lalu hapus, simpan anggaran, buat/hapus backup. Layar 375px: tanpa overflow di kelima tab; kontrol utama ≥ 32px. `<Toaster>` kini terpasang di root (sebelumnya semua toast tidak tampil sejak 8a). 21 test vitest; typecheck 0 galat. Belum: tombol restore backup (butuh keputusan desain: pemulihan menimpa DB aktif; dikerjakan bersama 8e), pesan peringatan subagent dari backend masih berbahasa Indonesia, navigasi atas belum responsif di bawah 360px.
**Status 8d (selesai, diuji di browser terhadap backend nyata):** halaman `/tasks` (tab di `?tab=`): *Scheduled* (buat/ubah/jeda/lanjut/jalankan sekarang/hapus; formulir jadwal untuk sekali/interval/harian/mingguan/cron dengan pratinjau 3 eksekusi berikutnya dari backend; pilihan jika aplikasi mati saat jadwal; batas waktu dan langkah; kanal notifikasi (daftar, desktop; Telegram tampil nonaktif sampai Fase 10) dan kejadian pemicu; riwayat eksekusi dengan hasil dan tombol stop), *Activity* (tugas agent dengan stop sungguhan, riwayat subagent dengan hasil dan token), *Notifications* (tandai dibaca), *Audit log* (filter nama tool, detail JSON). Terbukti: tugas mingguan dibuat lewat UI, "Run now" benar-benar dijalankan Gemini dan menghasilkan notifikasi di kanal `history` dan `desktop`, jeda/lanjut, ubah nama, hapus; 375px tanpa overflow di semua tab termasuk formulir. Komponen bersama dipindah ke `components/kit.tsx`. 25 test vitest. **Belum:** notifikasi OS (butuh Electron, 8f: `GET /api/notifications/stream` sudah ada di backend), tautan dari tugas ke percakapan asal (rute chat belum menerima id percakapan), riwayat subagent tanpa filter per tugas.
**Status 8e (selesai, diuji di browser terhadap backend nyata):** halaman `/knowledge` (tab di `?tab=`): *Memory* (daftar per jenis, cari dengan kata sendiri lewat FTS+vektor, tambah, hapus total), *Skills* (antrean persetujuan dengan peninjauan isi: `SKILL.md`, daftar berkas, diff untuk pembaruan, peringatan, permintaan tool yang ditegaskan bukan izin; **Approve baru aktif setelah isi dibuka**; pasang dari folder/zip/git; nyalakan/matikan, versi, rollback, hapus; skill yang berubah di disk ditandai diblokir), *Search* (kata di semua pesan termasuk arsip dengan sorotan, judul percakapan, buka percakapan langsung di chat). **Restore backup** (di Settings > Budget & backups): backend `POST /api/backups/{name}/restore` memeriksa backup (integritas, skema Works, tidak lebih baru dari kode), menyimpan salinan pengaman `…-before-restore.db` (dapat dipulihkan balik), menimpa database aktif lewat API backup SQLite, mempertahankan API key komputer ini, menaikkan skema backup lama, dan ditolak saat ada tugas berjalan; UI meminta konfirmasi dan menyarankan restart. Backend: endpoint baru `GET /api/skill-proposals/{name}` (tinjauan isi sebelum menyetujui) dan 17 test baru (`test_restore_backup.py`, termasuk backup skema lama v1 yang dinaikkan tanpa kehilangan baris); suite backend 2259 lulus; vitest 27; typecheck 0 galat. Tertutup di 375px. **Belum:** folder `files/` (lampiran, gambar) tidak ikut backup/restore (lampiran yang tak ada ditampilkan kedaluwarsa); memori tidak dapat diedit (hapus lalu tambah).
**Status 8f (selesai kecuali B7/B8; dikerjakan dua putaran, lihat catatan koreksi):** `apps/desktop` (Electron 44) mengikuti rancangan [design/8f-desktop.md](design/8f-desktop.md). Proses utama menyalakan backend di port acak loopback dengan token sesi acak per proses (port dan token tidak ditulis ke disk), menunggu `/health`, memuat UI lewat `app://works` dengan CSP ketat (skrip hanya `'self'` + `wasm-unsafe-eval`; gambar web diblokir kecuali diizinkan di Settings > Desktop; `unsafe-eval` hanya untuk dokumen sandbox Python), memberi `window.works` lewat preload (renderer sandbox tanpa Node), dan memblokir navigasi/jendela baru ke luar. **Tray = Open Works / Close window / Quit** (keputusan pemilik): tombol X menyembunyikan jendela (backend, penjadwal, notifikasi tetap jalan; petunjuk tray muncul sekali), Quit menghentikan semuanya dan, bila ada tugas berjalan, bertanya "N tasks are running. Quit anyway?" lalu menghentikan tugas lewat API. Backend memantau proses induk (`WORKS_PARENT_PID`, `parent_watch.py`) sehingga mati mendadak tidak meninggalkan backend yatim (terbukti: Electron dimatikan paksa, backend keluar sendiri dalam beberapa detik). Backend yang mati mendadak memunculkan dialog Restart / Show log / Quit (restart dibatasi 3 kali per menit; tidak ada restart diam-diam). **Settings > Desktop** (hanya di aplikasi desktop; `?section=desktop`): keep running in tray, autostart (status dibaca dari Windows, bukan dari saklar), start in tray (`--hidden` hanya bila dipilih), notifikasi OS beserta filter kejadian (completed/failed/needs_approval/missed), tombol uji notifikasi, Quit Works, gambar web, folder data/log, restart agent. Favicon situs tidak diminta ke Google di aplikasi desktop (tampil inisial domain). Notifikasi OS dari `/api/notifications/stream` (lanjut dari id terakhir; id disimpan di `desktop-state.json`). **Python di iframe sandbox dengan inti Pyodide lokal terbukti** di Electron (dokumen statis `/python-frame.html`). Python dibundel (`npm run bundle:python`, ±138 MB: CPython yang ada + `requirements.lock` lewat `uv --target`; keputusan: bukan embeddable/PyInstaller) dan **installer NSIS per-pengguna** (`npm run dist`, `electron-builder`, ±164 MB, tanpa tanda tangan kode). Uji: 16 unit desktop, 13 langkah e2e (`npm run test:e2e`: jembatan, token, CSP, halaman, Settings > Desktop, Python lokal, notifikasi OS, navigasi diblokir, X menyembunyikan ke tray, instance kedua memunculkan jendela, X dengan keep-running mati = Quit dan backend mati, kill paksa tanpa backend yatim), asap paket, dan `npm run test:installed` (instal senyap ke folder sementara, jalan dengan PATH tanpa Python/Node, uninstall bersih); 2266 test backend hijau. Rahasia tetap di backend (Credential Manager), jadi `safeStorage` tidak dipakai di 8f (dicadangkan untuk token Telegram, Fase 10). **Belum:** tanda tangan kode dan ikon `.ico` khusus; B7 (Docker nyata, daemon mati di mesin ini) dan B8 (beban ringan); tray dan notifikasi OS diuji lewat log dan menu template, bukan secara visual; login otomatis sungguhan dengan `--hidden` belum diuji lewat reboot; dialog Quit saat tugas berjalan diuji sebagai unit (keputusan dan teks), belum dengan tugas panjang sungguhan.
**Catatan koreksi 8f:** putaran pertama 8f dikerjakan dari cabang yang dibuat sebelum rancangan tray/Quit ([design/8f-desktop.md](design/8f-desktop.md), digabung ke `main` setelahnya) dibaca, sehingga tray berisi kotak centang, tidak ada dialog Quit, tidak ada watchdog, tidak ada layar crash, dan tab bernama "App". Putaran kedua (`fase-8f2-sesuai-rencana`) menyesuaikan semuanya dengan rencana. Pelajaran: sebelum memulai sub-fase, ambil `main` terbaru dan baca ulang `docs/design/*` yang relevan.
**Catatan ke 8f (Electron):** Chrome memblokir iframe sandbox beroigin opak yang mengambil berkas dari loopback (Local Network Access), jadi inti Pyodide lokal tidak dapat diuji di browser dev; verifikasi di Electron: penangan `app://` harus melayani `/pyodide/` dengan `Access-Control-Allow-Origin: *` dan MIME `application/wasm`, dan CSP harus mengizinkan `cdn.jsdelivr.net/pyodide` hanya untuk wheel. Utang kecil: kode kompres video/audio di `compress.ts` (FFmpeg dari unpkg) tidak terpakai chat; hapus bersama `@ffmpeg/*` saat membersihkan `compress.ts`. Favicon sumber web: di aplikasi desktop tidak lagi memanggil Google (tampil inisial domain); di mode browser dev masih memakai `s2/favicons`.
**Alasan urutan:** 8a dan 8-API-1/8-API-2 tidak menyentuh file yang sama, jadi dikerjakan bersamaan; risiko Electron/CSP diuji sejak 8a (smoke) sehingga 8f hanya pengemasan. 8c, 8d, 8e hanya mengubah UI setelah 8-API-2 selesai, jadi boleh paralel di sesi terpisah (titik bentrok: navigasi dan berkas rute). Uji nyata dilakukan di sub-fase yang membangun fiturnya, sekali, lewat UI. Tabel UI (`visual_events`, `ai_response_feedback`) dibuat lewat migrasi (mulai **0011**) hanya di sub-fase yang membutuhkannya.
**Gerbang akhir Fase 8:** chat, streaming, upload, Pyodide jalan; riwayat terbuka saat offline; tidak ada sisa `supabase-js`/`useAuth`/`_authenticated`; renderer tidak memegang API key; UI dapat dipakai di 375px.

## Fase 9: Pengembangan mandiri
Seluruh spesifikasi, alur, flag CLI, dan gerbang ada di [design/self-improvement.md](design/self-improvement.md). **Tidak termasuk:** agent mengubah supervisor.

## Fase 10: Telegram dan Tailscale
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 4–5.
**Audit:** batas API bot Telegram; `tailscale serve` di mesin pemilik; kesiapan UI di HP (hanya uji, UI sudah responsif dari Fase 8).
**Isi:**
- Kanal `telegram` (long polling, allowlist ID, `/stop` `/status` `/tasks` `/new`, tombol inline) dan `web-remote` di atas channel layer.
- Listener remote `127.0.0.1` port tetap lewat `tailscale serve` (tanpa Funnel); UI statis dilayani backend; pairing QR sekali pakai → token perangkat ter-hash, kedaluwarsa, bisa dicabut; origin tailnet diizinkan.
- Keep-awake selama akses remote aktif (autostart dan tray sudah di 8f).
- Kunci API di mesin tanpa Windows Credential Manager (mis. Docker/Linux) tetap lewat `.env`; `/api/secrets` menolak isi kunci di sana (lihat `services/agent/docs/secrets.md`).
**Tidak termasuk:** kanal lain, perubahan inti Run Manager.
**Status 10 (selesai, diuji otomatis; belum dengan bot dan tailnet sungguhan):** rincian operasional di [services/agent/docs/remote.md](../services/agent/docs/remote.md). *Remote:* `remote_access.RemoteGateway` di listener kedua `127.0.0.1:8765` (`WORKS_REMOTE_PORT`) yang menyala/mati dari Settings > Remote tanpa restart; menolak Funnel, host/origin asing, dan permintaan tanpa token perangkat; hanya rute pada daftar putih diteruskan (chat, percakapan, tugas, notifikasi, baca jadwal/memori/skill), sisanya 403 dan tercatat di audit; permintaan diteruskan dengan identitas internal dan kanal `web-remote` lewat scope ASGI (tidak bisa dipalsukan klien). Pairing: kode sekali pakai 5 menit (hash), QR dari desktop, token perangkat 256 bit (hash, 30 hari, dapat dicabut, maks 20), 5 tebakan salah mengunci. UI statis dilayani gerbang dengan CSP yang sama dengan desktop; halaman `/pair` menukar kode dan membuka chat; Settings disembunyikan di browser jauh. *Telegram:* long polling, daftar putih ID (hanya chat pribadi; ID lain tidak dibalas, dicatat di audit sekali per 10 menit), `/pair KODE` untuk mendaftar, `/new /stop /status /tasks`, jawaban teks maks 3 pesan, persetujuan lewat tombol inline dengan audit kanal `telegram`, pertanyaan yang tidak bisa jadi tombol diarahkan ke desktop; shell mati untuk Telegram; token bot terenkripsi (`telegram_bot_token`) dan tidak pernah masuk log. *Keep-awake:* Electron menahan tidur (`powerSaveBlocker`) selama listener remote jalan atau Telegram terhubung. Uji: 43 test backend baru (2309 hijau), 17 unit desktop, e2e 14 langkah termasuk alur remote nyata (aktifkan, pairing, chat terbuka, secrets/pengaturan 403, Funnel/host asing 403, UI ber-CSP, listener mati). **Belum:** uji dengan bot Telegram dan `tailscale serve` sungguhan (tidak ada akun/tailnet di sesi ini), UI pairing di HP 375px, `request_approval` aksi staged lama lewat kanal (aksi staged hanya dari chat), pembatas laju per perangkat selain pairing.
**Gerbang:** ID di luar allowlist ditolak; persetujuan tombol tercatat dengan kanal; token dicabut ditolak; listener tak terjangkau dari luar tailnet dan Funnel nonaktif; UI diuji di 375px.

## Fase 11: Plugin sebagai paket
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 5, 7.
**Audit:** format plugin Claude Code (skill + `.mcp.json`) dan lisensinya sebelum menjanjikan impor.
**Isi:** paket = manifest + skill + konfigurasi MCP, dipasang dari git/zip dengan persetujuan; kode berjalan sebagai server MCP di proses terpisah.
**Tidak termasuk:** Plugin SDK ala OpenClaw.
**Gerbang:** plugin tidak terpasang tanpa persetujuan; kode plugin tidak berjalan di proses agent.
