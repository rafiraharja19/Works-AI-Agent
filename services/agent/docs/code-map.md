# Peta kode backend (`Backend/ai/*.py`)

Satu baris per modul aplikasi (di luar `test_*.py`, `run_offline_tests.py`, `scripts/`, `evaluation/`). Kolom **Dokumen** menunjuk
dokumen rinci. Aturan dan penegakan: lihat [README.md](README.md). Test mengambil nama modul dari kolom pertama (backtick) — jangan
mengubah format baris.

Pipeline chat: `router` → `context_manager` → `rag` → `response_planner`/`prompt_builder` → `gemini_client` (+ tools) → `quality_gate`
→ `response_segments`/`artifacts` → disimpan oleh `main` (generator SSE).

## Pintu masuk & infrastruktur
| Modul | Peran | Dokumen |
|---|---|---|
| `main.py` | Perakit aplikasi FastAPI: membuat `app`, memasang router (`routers/*`), middleware (batas unggahan, CORS), lifespan penyapu, titik masuk `python main.py`. Tanpa logika endpoint | [architecture.md](architecture.md), [api-endpoints.md](api-endpoints.md) |
| `app_logging.py` | `_log_exception_frames`: traceback tanpa pesan exception | [error-handling.md](error-handling.md) |
| `routers/health.py` | Endpoint `GET /` dan `GET /health` (status, commit build, mode tanda tangan URI; `blocked` bila DB lebih baru dari aplikasi) | [api-endpoints.md](api-endpoints.md) |
| `routers/tts.py` | Endpoint `POST /api/tts` | [api-endpoints.md](api-endpoints.md) |
| `routers/exports.py` | Endpoint `POST /api/export/document` dan `/api/export/table` + nama berkas/Content-Disposition | [api-endpoints.md](api-endpoints.md) |
| `routers/files.py` | `GET /api/files/{path}`: sajikan `ai-generated/` dan `chat-uploads/` dari folder files lewat `chat_files.blob_path` (menolak traversal) | [api-endpoints.md](api-endpoints.md) |
| `routers/reminders.py` | Endpoint `POST /api/reminders/quick-create` | [api-endpoints.md](api-endpoints.md) |
| `routers/chat_actions.py` | Endpoint `POST /api/chat/action-response`: setujui/tolak operasi artifact `action`, idempoten per `(message_id, op_id)` | [architecture.md](architecture.md) |
| `chat_pipeline/files.py` | Persiapan chat: parser riwayat incognito, berkas sementara (suffix aman), unggah ke Gemini (`prepare_file_contexts`), resolusi referensi berkas | [file-processing.md](file-processing.md) |
| `chat_pipeline/sse.py` | `_sse`: format frame `data: {json}` | [architecture.md](architecture.md) |
| `chat_pipeline/finalize.py` | Finalizer bersama normal/resume: item generator, segmen v2 atau v1, artifact/action, persistensi, dan terminal kompatibel | [architecture.md](architecture.md), [response-segments.md](response-segments.md) |
| `chat_pipeline/helpers.py` | Dispatcher tool agentik (web search, kalkulator, buka berkas, room, reminder), sumber RAG untuk UI, judul otomatis | [architecture.md](architecture.md) |
| `chat_pipeline/stream_response.py` | Alur chat SSE: `_prepare_chat_stream` (persiapan di thread), generator `_stream_chat_response` (routing, konteks, Gemini agentik, simpan, `done`), penutup status `_schedule_stream_idle` | [architecture.md](architecture.md) |
| `routers/chat_stream.py` | Endpoint `POST /api/chat/stream` (SSE): menerima form, menjalankan persiapan, mengembalikan `StreamingResponse` | [architecture.md](architecture.md) |
| `routers/chat_steer.py` | Endpoint `POST /api/conversations/{conversation_id}/steer` dan `DELETE /api/conversations/{conversation_id}/steer/{steer_id}`: tambah/hapus catatan steer di `steer_inbox` untuk giliran yang berjalan (14c-6) | [api-endpoints.md](api-endpoints.md) |
| `chat_pipeline/resume_response.py` | Lanjutan turn yang dijeda `ask_user_question`: `_prepare_ask_user_response` (muat + validasi state + kepemilikan, lalu klaim; Phase 284) dan generator SSE `_stream_ask_user_response` | [architecture.md](architecture.md) |
| `routers/chat_resume.py` | Endpoint `GET /api/conversations/{conversation_id}/pending-question` (read-only whitelist) dan `POST /api/chat/ask-user-response` (SSE): melanjutkan turn yang dijeda setelah pengguna menjawab | [architecture.md](architecture.md) |
| `config.py` | Muat env (Supabase, Gemini, Tavily), kuota harian, burst guard, daftar origin CORS | [environment.md](environment.md) |
| `upload_limits.py` | Batas unggahan chat + batas body JSON non-chat (middleware ASGI) | [error-handling.md](error-handling.md) |
| `stream_runtime.py` | Jembatan iterator sinkron → async dengan satu thread per stream | [architecture.md](architecture.md) |
| `rollout.py` | Kohort canary/legacy per permintaan (ContextVar) | [rollout-runbook.md](rollout-runbook.md) |

## Routing, konteks, RAG
| Modul | Peran | Dokumen |
|---|---|---|
| `router.py` | Klasifikasi intent, kompleksitas, jenis tugas (TEXT/IMAGE_GEN/TTS), pemilihan model | [routing.md](routing.md) |
| `context_manager.py` | Susun konteks dari riwayat dengan anggaran token | [context-manager.md](context-manager.md) |
| `conversation_summary.py` | Ringkasan percakapan panjang (`running_summary`) | [context-manager.md](context-manager.md) |
| `conversations.py` | Akses tabel `conversations`/`messages` (kepemilikan, riwayat, simpan; `unarchive_conversation` saat pesan pengguna masuk, Phase 284) | [conversation.md](conversation.md) |
| `store/db.py` | Koneksi SQLite tunggal (WAL, RLock), `transaction()`, helper baris dengan dekode JSON/boolean, lokasi DB/folder files lewat env | [database.md](database.md) |
| `store/migrate.py` | Runner migrasi bernomor (`schema.sql` = versi 1, `migrations/NNNN_*.sql`) | [database.md](database.md) |
| `store/rpc.py` | Fungsi bertransaksi pengganti RPC Postgres: pohon percakapan, checkpoint ask_user, job riset, sapu status basi | [database.md](database.md) |
| `run_manager.py` | Run Manager (Fase 3): menjalankan generator frame tugas agent lepas dari HTTP, log event (memori + SQLite), langganan `Last-Event-ID`, stop, anggaran waktu | [run-manager.md](run-manager.md) |
| `channels.py` | Channel layer: `Principal`, `ChannelLayer.receive_message/start_chat/start_resume/subscribe/stop/pending_approval/answer_approval` | [run-manager.md](run-manager.md) |
| `routers/tasks.py` | `GET /api/tasks`, `GET /api/tasks/{id}`, `GET /api/tasks/{id}/events`, `POST /api/tasks/{id}/stop` | [api-endpoints.md](api-endpoints.md) |
| `routers/activity.py` | `GET /api/activity` (feed terpadu, `?status=`, `?limit=`) dan `POST /api/activity/read` (tandai dibaca); proses latar dikirim ke `store/activity` hanya dengan `label` | [api-endpoints.md](api-endpoints.md) |
| `routers/agent_runs.py` | `GET /api/agent-runs`, `GET /api/agent-runs/{id}/diff` (15.12-e), `POST .../stop` dan `DELETE .../worktree` (15.12-f); tidak ada endpoint merge | [api-endpoints.md](api-endpoints.md) |
| `routers/vault.py` | `GET/PUT/DELETE /api/vault` (15.7-b): daftar entri brankas (tanpa nilai), simpan, hapus; audit tanpa nilai. |
| `routers/browser.py` | `GET/PUT /api/browser` (15.7-a): sakelar browser Works, daftar situs, status; audit perubahan. |
| `routers/mcp_serve.py` | `GET/PUT /api/mcp-serve`, `POST/DELETE /api/mcp-serve/token` (15.8-a): sakelar, token khusus (tampil sekali), status; audit tanpa token. |
| `routers/execute_code.py` | `GET/PUT /api/execute-code` (15.8-c): sakelar mati-bawaan dan status Docker. |
| `routers/recovery.py` | `/api/recovery` dan `/api/recovery/restore` (T16-19): status dan pemulihan database rusak; hidup juga di mode terkunci `db_corrupt`. |
| `routers/skill_sources.py` | `/api/skill-sources` (15.8-d): daftar, tambah, hapus, dan pindai sumber skill tepercaya; hanya token sesi, tidak di akses jarak jauh, tanpa tool agent. |
| `routers/agent_import.py` | `/api/agent-import` (15.8-e): daftar, pindai, setujui, tolak, hapus item impor; hanya token sesi, tanpa tool agent dan tanpa akses jarak jauh. |
| `routers/plugin_commands.py` | `GET /api/plugin-commands`, `POST /api/plugin-commands/expand` (15.8-f): daftar dan perluasan slash command plugin; hanya token sesi. |
| `routers/tools_catalog.py` | `GET /api/tools-catalog`, `POST /api/tools-catalog/authored` (15.8-g): daftar semua tool dan pengajuan dari form; hanya token sesi. |
| `routers/external_agents.py` | `GET /api/external-agents` (sakelar + deteksi + batas) dan `PUT /api/external-agents/settings` (15.12-f); token dan jalur biner tidak pernah keluar | [api-endpoints.md](api-endpoints.md) |
| `store/agent_runs.py` | Riwayat run agent coding eksternal (15.12-c): `create` (hash + judul tersamar), `finish` (sekali, hasil disamarkan), `active`, `mark_interrupted` saat backend mulai | [database.md](database.md) |
| `store/activity.py` | Feed aktivitas terpadu (15.11-b): membaca tabel run yang ada, memetakannya lewat `run_status`, `waiting` dari `pending_tool_calls` + `needs_approval`, jendela 7 hari (baris aktif selalu ikut), `unread` dari `seen_at`, `mark_seen`; proses latar dikirim pemanggil | [run-manager.md](run-manager.md) |
| `tool_registry.py` | Registri nama tool bawaan (15.12-0), murni: satu entri per tool dengan peran `selectable`/`locked` (alasan)/`unlisted`/`reserved`; `supervisor/pipeline.BUILTIN_TOOL_NAMES` dan `subagents.NOT_SELECTABLE` diturunkan dari sini, `test_tool_inventory` menjaga kesesuaiannya dengan deklarasi dan `subagents.STATIC_TOOLS` | [tools-and-permissions.md](tools-and-permissions.md) |
| `worktrees.py` | Git worktree terpisah untuk agent coding eksternal (15.12-a): `create`/`list_worktrees`/`remove`/`diff`/`is_sensitive`; hanya akar repo di folder `readwrite` (bukan tautan), worktree di `<repo>/.works-worktrees/<id>` pada cabang `works/agent-<id>`; git lewat `subprocess` argv langsung tanpa hook dan prompt, ref/id divalidasi, repo tanpa commit atau dengan perubahan terlacak ditolak, maks 8 worktree, patch dipotong 1 MB | [tools-and-permissions.md](tools-and-permissions.md) |
| `github_status.py` | Status PR GitHub cabang folder kerja (14b 3.7): mengenali server MCP `server-github`/`github-mcp-server` yang disetujui, memanggil hanya tool baca (`list_pull_requests`, status/check runs), cache 60 dtk; galat menjadi `{github:"error"}`, tanpa server menjadi `not_connected` (`catalog_id` null; entri katalog menunggu pemilik) | [api-endpoints.md](api-endpoints.md) |
| `vault.py` | Brankas kredensial browser (15.7-b): nilai terenkripsi dengan master key rahasia, terikat satu domain (`resolve_for` menolak halaman di luar domain, http hanya untuk host lokal), `secret_values()` untuk penyamaran; tabel `vault_entries` (migrasi 0048). |
| `browser_control.py` | Browser asli untuk agent (15.7-a, 19.10a): pengaturan (mati bawaan, `mode` works/personal), keputusan `plan` auto/ask/deny per aksi (mode `personal`: semua yang mengubah selalu kartu; kata sandi ditolak `use_vault`), izin situs per percakapan (`grant_host_for`, bukan per tool), tool berbahaya selalu kartu, hasil dari situs terlarang diganti dan browser kembali kosong (`after`, satu panggilan yang disetujui dibebaskan), `apply_settings` (jalur tunggal Settings dan chat), proses Edge/Chrome dengan profil terpisah dan port CDP lokal. |
| `mcp_serve.py` | Works sebagai server MCP READ-ONLY (15.8-a): listener loopback sendiri (`WORKS_MCP_SERVE_PORT`, bawaan 8766, streamable HTTP stateless) di belakang `Gate` (loopback, tanpa Origin, token khusus; hanya hash disimpan), tool `search_memory`/`list_memories`/`search_conversations`/`list_conversations`/`get_conversation` dengan keluaran tersamar dan dipotong. |
| `tools_execute_code.py` | Tool `execute_code` (15.8-c): kode Python di kontainer Docker (`python:3.12-slim`, jaringan mati, 512 MB, 120 dtk, tanpa mount berkas pengguna), selalu kartu dengan kode utuh (tanpa izin sesi), RPC `works.call` lewat stdin/stdout dengan nonce hanya untuk `list_dir`/`read_file`/`search_files` (maks 50), keluaran dipotong dan tersamar, audit tanpa isi. |
| `skill_sources.py` | Katalog sumber skill (15.8-d): repo git https pilihan pemilik (`add` memvalidasi URL/subdir, maks 20), `refresh` memindai lewat `catalog_import.scan_repo` (gerbang yang sama dengan impor repo) dan mencatat hasil terakhir; tabel `skill_sources` (migrasi 0049). |
| `agent_import.py` | Impor dari agent lain (15.8-e): tata letak OpenClaw/Hermes/Claude Code (hanya berkas dikenal, tidak pernah auth/config/.env), pemisah memori `§`, rahasia/injeksi dilewati, antrean `import_items` (migrasi 0050) dan skill lewat `catalog_import.queue_skill_folders`; persetujuan menambahkan ke About me/Persona (versi bisa dikembalikan) atau menambah memori. |
| `plugin_extras.py` | Komponen tambahan plugin (15.8-f): `commands/*.md` (frontmatter, `$ARGUMENTS`/`$1`, sisipan shell/berkas dibuang) dan `hooks/hooks.json` format Claude Code diterjemahkan ke hook Works (PreToolUse/PostToolUse, peta nama tool, hanya command; tidak aktif sampai disetujui). |
| `plugin_commands.py` | Slash command plugin (15.8-f): `list_commands` dari folder plugin terpasang dan `expand("/plugin:perintah args")` menjadi prompt. |
| `tools_catalog.py` | Layar Tools (15.8-g): `list_all` menggabungkan tool bawaan (`subagents.catalog`), tool MCP, dan tool buatan (registry) dengan tier/status; `submit_from_form` memanggil `tool_authoring._submit(..., "create")` (jalur yang sama dengan agent). |
| `tools_subagent_profiles.py` | Tool `propose_subagent_profile` (20.3 tahap C): model utama MENGUSULKAN profil subagen; hanya desktop, bukan subagen/jadwal/incognito; tidak membuat atau menyalakan apa pun; usulan tercatat dengan pelaku `agent` | [subagents.md](subagents.md) |
| `tools_plugins.py` | Tool `plugins_list` (15.8-f): plugin terpasang beserta skill, server MCP, command, dan jumlah hook; tanpa jalur/skrip/konfigurasi; hasil ditandai tidak tepercaya; hanya bila ada plugin; tidak untuk subagent. |
| `tools_capabilities.py` | Tool `capabilities_overview` (kemampuan diri): gambaran terstruktur hanya-baca tentang tool bawaan (tingkat izin, kartu, boleh untuk subagen), skill, server MCP, plugin, profil dan batas subagen, serta item katalog yang belum terpasang; teks pihak ketiga dipotong dan ditandai tidak tepercaya; hanya model utama | [tools-and-permissions.md](tools-and-permissions.md) |
| `tools_vault.py` | Tool `vault_list`/`vault_fill` (15.7-b): nama dan domain saja ke model; `vault_fill` selalu kartu (tanpa izin sesi), alamat halaman dibaca ulang dari browser saat disetujui, nilai diketik Works lewat `browser_type` dan hasilnya dibuang; hanya bila browser menyala dan brankas berisi entri, tidak di incognito/subagent. |
| `tools_browser.py` | Tool `browser_manage` (19.10a): `status` langsung, `enable`/`disable`/`set_mode`/`allow_site`/`forget_site` selalu kartu (tanpa izin sesi, tidak otomatis di Auto/amplop/smart approval, diblokir di Plan, tidak untuk subagen); `apply` memakai `browser_control.apply_settings`. | [tools-and-permissions.md](tools-and-permissions.md) |
| `external_agents.py` | Agent coding eksternal (15.12-b), hanya Claude Code: `detect` (terpasang, versi, token tersimpan; tanpa nilai token), `build_argv` (`claude -p --restricted`, alat eksplisit, `dontAsk`, web/MCP mati, anggaran dibatasi), `start` (di worktree agent lewat `process_manager` jenis `agent`, prompt disamarkan lewat stdin, lingkungan anak = minimal + `CLAUDE_CODE_OAUTH_TOKEN`), `parse_result` (gagal tertutup; galat token diberi pesan khusus), `inspect_worktree` (berkas repo yang memengaruhi agent, untuk kartu) | [tools-and-permissions.md](tools-and-permissions.md) |
| `coding_rules.py` | Coding rules (22.3-b): level `off`/`lite`/`full`/`ultra` (`ui.coding_rules`, bawaan off), `block()` membaca teks Ponytail dari `catalog/coding_rules.json`; `wrap_task` untuk prompt `coding_agent`, `block` untuk `build_prompt(coding_rules_text=)` pada giliran chat ber-tool tulis berkas | [tools-and-permissions.md](tools-and-permissions.md) |
| `terse_style.py` | Level Terse (22.3-c): nilai `terse` pada `response_length`; `block(message)` membaca teks Caveman (Apache-2.0) dari `catalog/terse_style.json`, kosong untuk giliran berisiko tinggi; `block_for_turn` untuk `build_prompt(terse_text=)` (hanya bila preferensi `terse`, bukan incognito) | [response-guidance.md](response-guidance.md) |
| `tools_coding_agent.py` | Tool `coding_agent` (15.12-d/e): `merge` (kartu terpisah dengan diff, tujuan = cabang aktif, berkas sensitif menolak, diff diperiksa ulang saat disetujui), `start` (validasi, kartu persetujuan tanpa izin sesi, eksekusi: worktree + `external_agents.start` + catatan `agent_runs` + pengawas), `status`, `diff` (tidak tepercaya, berkas sensitif ditandai), `stop`; ditawarkan hanya bila sakelar menyala, bukan incognito/subagent | [tools-and-permissions.md](tools-and-permissions.md) |
| `store/tasks.py` | Tabel `agent_tasks` dan `agent_events` (buat, tambah event, selesai, interrupted, retensi) | [run-manager.md](run-manager.md) |
| `permissions.py` | Kebijakan izin tool (Fase 4): tingkat `read`/`write`/`exec`, keputusan per kanal, `resolve_path` terbatas pada folder yang diizinkan | [tools-and-permissions.md](tools-and-permissions.md) |
| `environment_info.py` | Blok prompt "lingkungan komputer" (T16-20): sistem operasi dan jalur Home/Downloads/Documents/Desktop asli (folder bawaan Windows, menghormati OneDrive) plus folder izin, hanya saat tool berkas ditawarkan; mencegah model menebak jalur Linux. |
| `execution_discipline.py` | Aturan eksekusi tetap + perintah per giliran untuk prompt yang menawarkan tool lokal (Fase 21, kepatuhan): bertindak dengan tool, folder luar lewat kartu di chat, jangan menyuruh pengguna mengerjakan sendiri, jangan klaim selesai tanpa hasil tool; mengenali pesan konfirmasi/perintah pendek ("iya", "lakukan", "jalankan ini"). Hanya petunjuk prompt, bukan gerbang. |
| `executor.py` | `Executor`: `HostExecutor` (timeout, batas keluaran, env minimal) dan `DockerExecutor` (kontainer dikeraskan, argv diperiksa `hardening_problems`) | [tools-and-permissions.md](tools-and-permissions.md) |
| `store/audit.py` | `audit_log` append-only dan `allowed_folders` | [tools-and-permissions.md](tools-and-permissions.md) |
| `tools_local.py` | Tool lokal `list_dir`/`read_file`/`search_files` (otomatis), `write_file`/`run_shell` (lewat persetujuan); `run_approval` mengeksekusi setelah disetujui; semua keputusan masuk `audit_log` | [tools-and-permissions.md](tools-and-permissions.md) |
| `untrusted.py` | `mark()`: menandai hasil tool bermuatan luar sebagai data tidak tepercaya | [tools-and-permissions.md](tools-and-permissions.md) |
| `run_status.py` | Kamus status terpadu (15.11-a), murni: memetakan status tiap sumber (tugas chat, jadwal, subagent, tugas latar, workflow, tujuan, pertanyaan/persetujuan menunggu, proses latar) ke `running`/`waiting`/`paused`/`done`/`failed`/`cancelled` + `reason`, satu bentuk baris untuk feed Activity, notifikasi, dan tray; status tak dikenal menjadi `failed` (`unknown`); ringkasan satu baris, disamarkan, ≤160 karakter, teks perintah proses tidak dipakai | [run-manager.md](run-manager.md) |
| `run_context.py` | `RunContext` (kanal, id tugas, percakapan) pada ContextVar, diisi Run Manager, dibaca tool/audit | [run-manager.md](run-manager.md) |
| `mcp_oauth.py` | OAuth server MCP jarak jauh: penyimpanan token terenkripsi (`secret_store`), alur masuk (browser sistem + callback ber-`state`), penyedia SDK dengan refresh senyap | [tools-and-permissions.md](tools-and-permissions.md) |
| `mcp_secrets.py` | Rahasia per server MCP (15.9-c): nilai satu variabel env disimpan di brankas (`mcp_env_<hash>`), dipetakan ke `env_refs`, dicabut kapan saja, tidak pernah dikembalikan; `manifest()` untuk kartu persetujuan (perintah, paket, env terisi/belum, penilaian katalog) | [tools-and-permissions.md](tools-and-permissions.md) |
| `osv_check.py` | Cek advisori OSV (22.6-a): `check` untuk `paket@versi` npx/uvx yang dipin; `MAL-` = malware (tolak), OSV tak terjangkau = `unchecked` (K-13), cache memori, transport dapat disuntik | [tools-and-permissions.md](tools-and-permissions.md) |
| `mcp_pin.py` | Pin server MCP (15.9-d), murni: `pin_problem` (npx/uvx wajib versi persis), `canonical_command`, `tools_hash` (SHA-256 `name`+`description`+`inputSchema` terurut) | [tools-and-permissions.md](tools-and-permissions.md) |
| `mcp_manager.py` | Klien MCP (stdio + Streamable HTTP) lewat SDK `mcp`: hanya server `approved`, env minimal, tool `<server>__<tool>`, loop event di thread sendiri, dispatcher | [tools-and-permissions.md](tools-and-permissions.md) |
| `routers/admin.py` | Folder yang diizinkan, log audit, dan persetujuan pemasangan server MCP | [api-endpoints.md](api-endpoints.md) |
| `catalog_import.py` | Impor massal skill dari repo git (15.9-e): clone dangkal, validasi, `static_scan`, antrean `catalog_items` + salinan yang dinilai (`catalog-cache`), `approve` memasang tepat salinan itu; kuota 10 impor/24 jam, 50 skill/repo, 200 antre | [skills.md](skills.md) |
| `curated_catalog.py` | Katalog terkurasi (19.1-19.2): memuat dan memeriksa `catalog/curated.json` (SHA 40 hex, hash isi, lisensi MIT/Apache/BSD/ISC/CC0, tanpa versi mengambang, MCP npx/uvx versi persis, `tree_hash` MCP = `manifest_hash` definisi server), `install` mengantre skill (SHA dipin lewat `skills_store.clone_git(commit=)`), server MCP (definisi `mcp.json`, risiko `medium`), dan plugin (usulan `plugin_store.stage`); `check_updates` membandingkan HEAD upstream dengan pin | [skills.md](skills.md), [../../../docs/design/katalog-kurasi.md](../../../docs/design/katalog-kurasi.md) |
| `catalog_manifest.py` | Daftar rekomendasi yang bisa diperbarui tanpa rilis: verifikasi tanda tangan Ed25519 (`PUBLIC_KEYS_B64`), anti-rollback (`sequence`), cache `<data>/catalog/remote-manifest.json` yang diperiksa ulang setiap dimuat, fallback ke bundel | [skills.md](skills.md) |
| `mcp_import.py` | Impor `claude_desktop_config.json` / `.mcp.json` (19.2): server didaftarkan `pending` lewat `mcp_store.add_server`, env literal dibuang (hanya rujukan `${NAME}` yang dipetakan), SSE dilewati | [tools-and-permissions.md](tools-and-permissions.md) |
| `skill_requirements.py` | Prasyarat skill (19.3): `parse` membaca `metadata.openclaw.requires/os` dan `platforms`/`required_environment_variables`/`prerequisites`/`metadata.hermes.requires_tools` dari SKILL.md; `evaluate`/`status` memeriksa program di PATH, env, OS Windows, dan tool Works dengan cache 5 menit; petunjuk instalasi winget/scoop, bukan Homebrew | [skills.md](skills.md) |
| `skill_secrets.py` | Rahasia per skill (19.4): nilai variabel env skrip skill di brankas (`skill_env_<hash>`), hanya nama yang dideklarasikan, kunci Works dan variabel proses/proxy ditolak, nilai tidak pernah dikembalikan; `injectable` memberi nilai hanya untuk item katalog `approved` dengan hash isi yang sama | [skills.md](skills.md) |
| `skill_sandbox.py` | Tool `run_skill_script` (15.9-d): skrip `scripts/` skill berjalan di `DockerExecutor` (salinan folder read-only, citra daftar putih, jaringan mati kecuali item katalog disetujui untuk isi yang sama), keluaran tidak tepercaya | [skills.md](skills.md) |
| `static_scan.py` | Analisis statis skrip item katalog (15.9-b), murni: kategori temuan (exec, network, install, destructive, pipe_to_shell, obfuscated, ...), `risk` low/medium/high turunan dari kode, runtime, nama env, host API, `describe()` untuk kartu | [skills.md](skills.md) |
| `store/catalog.py` | Manifes sidecar item katalog (`catalog_items`, 15.9-b): sumber, SHA, lisensi, hash isi, risiko dari `static_scan`, status tinjauan; isi yang berubah = baris baru berstatus `new` | [skills.md](skills.md) |
| `store/mcp.py` | Registri server MCP (`mcp_servers`) | [tools-and-permissions.md](tools-and-permissions.md) |
| `agent_memory.py` | Memori agent: tambah/dedupe/hapus total, pencarian hibrida FTS + sqlite-vec (RRF), backfill embedding | [memory.md](memory.md) |
| `tools_memory.py` | Tool `memory_search` / `memory_save` (batas 5 simpan per tugas, redaksi rahasia, audit) | [memory.md](memory.md) |
| `memory_extract.py` | Ekstraksi memori setelah giliran (opt-in `AGENT_MEMORY_EXTRACT`) | [memory.md](memory.md) |
| `routers/conversations.py` | `/api/conversations*`, `/api/messages/*` (catatan, keputusan aksi, umpan balik), `/api/pending-tool-calls/*` | [api-endpoints.md](api-endpoints.md) |
| `store/chat_data.py` | Akses data percakapan/pesan untuk UI (pengganti PostgREST Supabase) | [api-endpoints.md](api-endpoints.md) |
| `provider_admin.py` | Validasi dan CRUD provider/model/rute peran untuk UI, tambah cepat, probe, dan impor massal pool kunci per `kind` (25.6; atomik, batas 50, rahasia tidak dikembalikan) | [providers.md](providers.md) |
| `provider_presets.py` | Loader murni preset provider (22.2-a): memeriksa `catalog/provider_presets.json` (id unik, `kind` dikenal, https kecuali localhost untuk lokal; satu entri salah = berkas ditolak) | [providers.md](providers.md) |
| `model_catalog.py` | Katalog harga dan kapabilitas model (25.4, ADR §9): snapshot bawaan `catalog/models_dev.json.gz` (MIT) + cache JSON atomik di `<data>/model_catalog/{models_dev,openrouter}.json`; refresh manual + harian otomatis (> 24 jam, hormati K-14) lewat transport ber-host-pin tanpa kredensial dan tanpa retry; pilihan sumber harga per model di `app_settings` (`catalog_price_source:<provider_id>:<model_id>`); harga manual selalu menang dan harga katalog tidak ditulis ke `provider_models` | [providers.md](providers.md) |
| `local_runtime.py` | Nyalakan server lokal sekali klik (25.2): hanya Ollama (`ollama serve`) dan LM Studio (`lms server start`), perintah tetap tanpa shell, berkas program hanya dari lokasi pasang resmi yang dipin (bawaan, lalu `InstallLocation` kunci Uninstall ber-AppId tetap untuk Ollama; `PATH` tidak dibaca), dijalankan lewat `local_runtime_launch.py` (peluncur perantara yang langsung keluar, memutus pohon proses backend; env tanpa nama rahasia Works), tunggu port maks 20 dtk; `status()` terpasang/hidup tanpa path | [providers.md](providers.md) |
| `local_runtime_launch.py` | Peluncur perantara 25.2 (M1): dijalankan `python -I`, memvalidasi ulang exe (`ollama.exe`/`lms.exe`, absolut, ada) dan argumen tetap, menjalankan server terlepas, lalu keluar; hanya pustaka standar | [providers.md](providers.md) |
| `local_models.py` | Katalog dan unduh model Ollama (25.5): memuat `catalog/ollama_models.json` (tolak duplikat, kolom kosong, ukuran tak masuk akal, tag `-cloud` tidak konsisten), menggabungkannya dengan model terpasang dari `/api/tags` (Ollama) di 127.0.0.1:11434, cek ruang disk di folder model Ollama, dan mengelola satu unduhan `POST /api/pull` (progres per lapisan, batal, thread sendiri, log peristiwa SSE); hanya nama dari katalog yang sampai ke Ollama, host dipin ke loopback, model cloud memeriksa masuk akun lewat `/api/me` (Ollama). Tidak mengimpor `local_runtime`; bukan tool agent | [providers.md](providers.md), [api-endpoints.md](api-endpoints.md) |
| `routers/providers.py` | `/api/providers*`, `/api/models*`, `/api/roles*` | [api-endpoints.md](api-endpoints.md) |
| `routers/backups.py` | `/api/backups*`: backup database ke folder tetap | [api-endpoints.md](api-endpoints.md) |
| `api_errors.py` | Bentuk galat API seragam `{code, message}` (`api_error`, `detail_message`) dan handler global yang membungkus `HTTPException` bertipe teks | [api-endpoints.md](api-endpoints.md) |
| `routers/budget.py` | `/api/settings/budget`: anggaran token per tugas dan batas USD per bulan; `/status` | [api-endpoints.md](api-endpoints.md) |
| `routers/approvals.py` | `/api/approval-policy`, `/api/approval-rules`, `/api/approval-session`, `/api/approvals/{pending_id}/rule` (26.2): aturan regex izinkan/tolak, batas waktu kartu, blocklist (hanya-baca), izin sesi (15.1-f) | [api-endpoints.md](api-endpoints.md) |
| `routers/shell_output.py` | `/api/shell-output/{output_id}`: membuka output shell utuh yang diringkas (15.1-j) | [api-endpoints.md](api-endpoints.md) |
| `routers/checkpoints.py` | `/api/checkpoints`: daftar giliran yang mengubah berkas, diff pemulihan, dan restore (15.1-e) | [api-endpoints.md](api-endpoints.md) |
| `routers/retention.py` | `/api/settings/retention` dan `/api/maintenance/prune`: batas retensi data dan pembersihan manual | [api-endpoints.md](api-endpoints.md) |
| `routers/inbox.py` | `GET /api/inbox` (antrean persetujuan terpusat) dan `GET /api/setup/status` (kesiapan onboarding) | [api-endpoints.md](api-endpoints.md) |
| `routers/remote.py` | `/api/remote*`: pengaturan akses jarak jauh, kode pairing perangkat, daftar/cabut perangkat (hanya listener desktop) | [remote.md](remote.md) |
| `routers/telegram.py` | `/api/telegram*`: aktif/nonaktif kanal Telegram, daftar ID yang diizinkan, kode pairing `/pair` | [remote.md](remote.md) |
| `routers/email.py` | `/api/email*`: aktif/nonaktif kanal Email, klien OAuth Google (alias lama), sambung/putus Gmail, daftar pengirim, kode pairing | [remote.md](remote.md) |
| `routers/google.py` | `/api/google*`: konfigurasi klien OAuth Desktop bersama Gmail/Drive, Picker API key terenkripsi, App ID, folder simpan, sambung/putus Google Drive (`drive.file`) | [remote.md](remote.md) |
| `routers/google_drive.py` | `/api/google/drive/*`: sesi Picker loopback dan proxy Drive REST (daftar, metadata, unduh, unggah, buat folder); token hanya di backend | [remote.md](remote.md) |
| `routers/whatsapp.py` | `/api/whatsapp*`: pengaturan, pasang/hapus komponen, putuskan tautan | [remote.md](remote.md) |
| `store/app_settings.py` | Pengaturan aplikasi umum (tabel `app_settings`) | [database.md](database.md) |
| `store/remote.py` | Perangkat berpasangan (token ter-hash), kode pairing sekali pakai, pengaturan remote/Telegram, percakapan per chat Telegram | [remote.md](remote.md), [database.md](database.md) |
| `store/skill_requests.py` | Permintaan skill dari agent (jembatan data agent -> supervisor; agent hanya menulis di sini) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `store/personal_reminders.py` | CRUD pengingat pribadi untuk UI (tindakan langsung pengguna) | [api-endpoints.md](api-endpoints.md) |
| `routers/search_memory.py` | `GET /api/search`, `/api/memories*` | [api-endpoints.md](api-endpoints.md) |
| `store/search.py` | Pencarian pesan FTS5 (`search_messages`) dan sanitasi kueri | [memory.md](memory.md) |
| `skill_format.py` | Parser + validator `SKILL.md` (agentskills.io), hash pohon, alias nama tool; murni | [skills.md](skills.md) |
| `skills_store.py` | Antrean persetujuan, pasang (folder/zip/git), diff, versi + rollback, integritas hash, daftar prompt | [skills.md](skills.md) |
| `plugin_store.py` | Plugin sebagai paket: validasi manifest/skill/.mcp.json, antrean persetujuan, pasang/perbarui/lepas komponen (skill + server MCP); tanpa eksekusi kode plugin | [plugins.md](plugins.md) |
| `supervisor/egress.py` | Jaringan Docker `internal`/`egress` dan proxy keluar allowlist untuk kontainer penilai Fase 9 (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/judge_runner.py` | Penilai Claude Code di kontainer: argv terkeras, flag baca-saja terukur, token hanya lewat lingkungan, gagal tertutup, satu sekaligus, batas waktu/anggaran (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/fixer_runner.py` | Fixer Claude Code di kontainer terpisah (Read/Grep/Glob/Edit/Write pada salinan, satu mount tulis `/out`); hasil divalidasi (izin tak melebar, spesifikasi/tes tak dilemahkan) lalu hanya jadi kandidat baru untuk pipeline penuh (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/registry.py` | Registry versi/hash/manifest/status dan riwayat tes; hanya versi aktif terlihat agent; agent hanya boleh `propose`; rollback saat ditarik (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/limits.py` | Batas penilai: 20 per 24 jam, jeda saat batas paket tercapai, pencatatan pemakaian, `LimitedJudge` (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/gates.py` | Gerbang deterministik kandidat: layout, manifest, nama, rahasia, kode (AST), dependensi terkunci + lisensi, skill, dan uji kontainer tanpa jaringan (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/pipeline.py` | Evaluasi kandidat: jalankan gerbang, catat ke registry, tolak bila gagal; kontainer tak tersedia = tetap kandidat (bisa diulang) (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/skill_worker.py` | Memproses permintaan skill dari agent: registry -> gerbang -> penilai -> antrean persetujuan pengguna; hapus lunak skill buatan agent; worker latar (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/host.py` | Menjalankan worker supervisor sebagai PROSES ANAK (`python -m supervisor.process`): lingkungan daftar putih tanpa kunci penyedia/token sesi, mati bersama backend, nyalakan ulang bertahap, `WORKS_SUPERVISOR_MODE=inline` untuk mode lama | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/process.py` | Titik masuk proses anak supervisor: loop `skill_worker.process_one`, dibangunkan lewat berkas `supervisor.wake` | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/manifest.py` | Ringkasan izin manifest tool dan perbandingan antarversi (penambahan domain/mount/env/batas) untuk kartu persetujuan (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/tool_tests.py` | Uji fungsi kandidat tool di kontainer tanpa jaringan: tes agent (`unittest`) dan kasus uji independen penilai lewat harness supervisor (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/tool_store.py` | Penyimpanan versi tool yang disetujui, tak berubah dan terhash (`<data>/tools/<nama>/v<versi>/`) (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `supervisor/deps_build.py` | Bangun dependensi pihak ketiga tool: `pip download` wheel-saja lewat proxy PyPI, hash dan lisensi dari metadata, pasang offline ke `site/`, hash pohon dicatat di registry (jalur terlindungi) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `tools_skills.py` | Tool `use_skill` / `propose_skill` / `report_skill_outcome` | [skills.md](skills.md) |
| `tool_compression.py` | Sakelar `off`/`shadow`/`on` dan pengukuran bayangan (15.10-b): di `shadow` tiap hasil tool diukur pada salinan lewat `tool_compress` dan dicatat ke `tool_compression_stats` + `model_usage.saved_tokens` (estimasi chars / 4); `on` ditolak; `snapshot` untuk Usage dengan anjuran gerbang (hemat < 10% token hasil tool atau < 3% total masukan = kecil) | [providers.md](providers.md) |
| `tool_output.py` | Output tool mengalir (14c-2, AS-39): `Coalescer` menggabung potongan stdout/stderr tiap 50 ms dan memecahnya ≤ 8 KB per frame (anggaran per stream = `max_output`); `call` menjalankan tool `run_shell` di thread sendiri dan meng-yield item `__tool_output__` yang diubah `ActivityTracker.output` menjadi frame SSE `tool_output`; dipakai `HostExecutor` dan nanti penerjemah event CLI (23-a) | [gemini-client.md](gemini-client.md) |
| `tool_activity.py` | Frame `tool_activity` per panggilan tool (14b.B4a): `kind`, ringkasan satu baris Inggris, `target`, status, durasi, `exit_code`, potongan hasil ≤ 2 KB tersamar, `shell_output_id`, `stats`; `ActivityTracker` dipakai `ResponseFinalizer` dan hasilnya disimpan di `messages.tool_activity` | [gemini-client.md](gemini-client.md) |
| `steer_inbox.py` | Kotak masuk steer (14c-6, AS-42): catatan pengguna per percakapan di memori (`add`/`remove`/`drain`/`clear`, maks 5, aman thread); `gemini_client._run_agentic_loop` menguras kotak sebelum tiap panggilan model dan menyisipkan teks ke pesan user terakhir (item `__steer__`); `RunManager._drive` membuang sisa saat Stop/galat; rute `routers/chat_steer.py`. Fase 23 memakai kotak yang sama untuk Codex (`turn/steer`) dan antrean Claude Code | [api-endpoints.md](api-endpoints.md) |
| `tool_retry.py` | Retry satu langkah tool (14c-5): baca checkpoint, cek tingkat tidak berubah, klaim, jalankan ulang lewat dispatcher chat (kebijakan izin ikut, kartu baru = `approval_required`), timpa item di `messages.tool_activity`; rute `routers/tool_steps.py` | [api-endpoints.md](api-endpoints.md) |
| `tool_compress.py` | Kompresi hasil tool (15.10-a), murni: deteksi jenis (diff/grep/log/listing/terminal), buang kode terminal dan progres, rapatkan baris kosong, ringkas baris berulang (`[xN]`) dan daftar sangat panjang; hanya string > 2.000 karakter dari `search_files`/`list_dir`/`process_manage`/tool MCP; selalu salinan, tidak pernah lebih panjang. Baru dipakai mode bayangan (15.10-b) | [providers.md](providers.md) |
| `tool_authoring.py` | Tool agent `create_tool`/`update_tool`/`delete_tool`: hanya menulis permintaan untuk supervisor (tanpa mengimpor `supervisor`) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `tool_runtime.py` | Tool agent `list_tools`/`run_tool`: menjalankan fungsi tool aktif per panggilan di kontainer Docker tanpa jaringan, setelah hash salinan tersimpan dicocokkan dengan registry (tanpa mengimpor `supervisor`) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `tool_net.py` | Jaringan per panggilan untuk tool aktif: jaringan internal + proxy allowlist yang hanya meneruskan domain manifest (`host:443`), dibuang setelah panggilan (tanpa mengimpor `supervisor`) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `capabilities.py` | Kemampuan dinamis per giliran (tool lokal/memori/skill/MCP + blok skill), dikumpulkan di thread | [skills.md](skills.md) |
| `catalog_feed.py` | Folder manifes katalog milik pemilik (1.9.0): memuat `*.json` dengan validator yang sama, per berkas/item yang salah dilewati dan dilaporkan, bentrok id ditolak; sakelar persetujuan otomatis (mati bawaan) dan folder (dilindungi dari tulisan agent lewat `permissions.protected_paths`) | [memory.md](memory.md) |
| `catalog_verify.py` | Gerbang verifikasi mesin G1-G10 (1.9.0): sumber, lisensi, paket MCP dipin/umur >= 14 hari/tanpa skrip pasang (registri disuntik), injeksi, rahasia, risiko skrip, plugin tanpa hooks, bentrok nama | [memory.md](memory.md) |
| `auto_approve.py` | Sinkronisasi folder manifes (hanya klik pemilik, tugas latar) dan persetujuan otomatis item yang lolos gerbang lewat jalur persetujuan yang sama (pelaku `system`, server MCP tidak disambungkan), cadangan DB sebelum sinkronisasi, `revoke_all` | [memory.md](memory.md) |
| `routers/catalog.py` | `/api/catalog*` (impor repo, tinjau, setujui/tolak, citra sandbox, persetujuan otomatis folder manifes) | [api-endpoints.md](api-endpoints.md) |
| `routers/skills.py` | `/api/skills*`, `/api/skill-proposals*` | [api-endpoints.md](api-endpoints.md) |
| `routers/plugins.py` | `/api/plugins*`: ajukan, setujui, tolak, lepas | [plugins.md](plugins.md) |
| `routers/supervisor.py` | `/api/supervisor*`: status penilai/batas/registry dan tarik versi (hanya pemilik) | [self-improvement.md](../../../docs/design/self-improvement.md) |
| `schedule.py` | Mesin jadwal murni: validasi + `next_run` untuk `once`/`interval`/`daily`/`weekly`/`cron` (parser cron sendiri), pratinjau | [scheduler.md](scheduler.md) |
| `scheduler.py` | Scheduler tugas terjadwal: tick tiap 15 dtk, catch-up/skip, anti-tumpuk, eksekusi lewat channel layer (kanal `scheduler`), ringkasan hasil, notifikasi | [scheduler.md](scheduler.md) |
| `notifier.py` | Fan-out notifikasi ke kanal yang dipilih pengguna per tugas | [scheduler.md](scheduler.md) |
| `parent_watch.py` | Watchdog induk: bila `WORKS_PARENT_PID` diisi, utas latar memeriksa induk tiap 2 detik dan menutup database lalu keluar bila induk mati (Windows: OpenProcess; jangan `os.kill(pid, 0)`, itu membunuh proses) | [environment.md](environment.md) |
| `remote_access.py` | `RemoteGateway`: satu-satunya jalan masuk dari luar mesin (tolak Funnel/host/origin asing, token perangkat, daftar putih rute, penggantian identitas ke `web-remote`, UI statis ber-CSP) | [remote.md](remote.md) |
| `remote_server.py` | Siklus hidup listener remote (uvicorn kedua di 127.0.0.1, mengikuti pengaturan `remote_enabled`) | [remote.md](remote.md) |
| `channel_progress.py` | Gelembung progres kanal (14c-7a, AS-38), netral kanal: `ProgressState` (frame `tool_activity`/`tool_output`/`status` → langkah), `render` (tingkat `summary`/`detail`), `ProgressBubble` (satu pesan per giliran, pembaruan digabung, ≤ 1 edit/dtk, 429 dihormati, ditutup dengan hapus); dipakai `telegram_gateway.py`, `whatsapp_gateway.py` (14c-7b), nanti run CLI kanal (23-f) | [remote.md](remote.md) |
| `telegram_gateway.py` | Kanal Telegram: long polling, daftar putih ID, `/pair`, perintah, jawaban, tombol persetujuan inline; `TelegramService` menyala/mati mengikuti pengaturan | [remote.md](remote.md) |
| `automation_pause.py` | Henti darurat otomasi (22.6-b, K-14): `set_paused` (setelan `ui.automation_paused` + `audit_log`), `command` untuk `/pause` dan `/resume` di kanal (pemanggil wajib sudah memeriksa daftar izin), `catch_up_count`; jadwal, proactive, webhook, belajar latar, Telegram, WhatsApp, dan email membaca `app_settings.automation_paused()` | [remote.md](remote.md) |
| `budget_guard.py` | Batas belanja bulanan ditegakkan (22.6-d, K-17): `status` (biaya bulan UTC dari `usage_calls`, `null`/0 = tanpa batas), `block_reason(trigger)` untuk jadwal/proactive/webhook/tugas latar (`paused` menang atas `budget_exceeded`, keduanya dicatat), `check_thresholds` (notifikasi 80% dan 100%, satu kali per bulan) | [api-endpoints.md](api-endpoints.md) |
| `email_gateway.py` | Kanal Email (19.8): polling Gmail `history.list` 60 detik, pengirim wajib di daftar persis DAN lolos DKIM/DMARC (`Authentication-Results` teratas dari `mx.google.com`), pairing `/pair KODE`, kutipan/forward/nama lampiran sebagai data tidak tepercaya, balasan in-thread hanya ke pengirim, persetujuan tidak bisa dijawab lewat email; `EmailService` | [remote.md](remote.md) |
| `whatsapp_gateway.py` | Kanal WhatsApp (19.9): `SidecarProcess` menjalankan sidecar sebagai proses anak (JSON-lines), `WhatsAppGateway` (hanya DM dari nomor terdaftar, persetujuan bernomor dengan kode, batas 30 pesan/jam), `WhatsAppService` (mulai ulang terbatas, sesi tersegel terenkripsi) | [remote.md](remote.md) |
| `whatsapp_install.py` | Pemasangan komponen WhatsApp: wheel dipin hash dari `whatsapp_sidecar/lock.json`, hanya `files.pythonhosted.org`, ke `<data>/whatsapp/pkgs` | [remote.md](remote.md) |
| `whatsapp_sidecar/` | `sidecar.py` (satu-satunya tempat neonize dimuat; protokol JSON-lines di stdout, tanpa port) dan `lock.json` (21 wheel Windows x64 Python 3.14 dengan sha256) | [remote.md](remote.md) |
| `store/whatsapp.py` | Pengaturan WhatsApp di `app_settings`: sakelar, pengakuan risiko, nomor E.164, percakapan per nomor | [remote.md](remote.md) |
| `google_oauth.py` | Grant Google sempit untuk Email (19.8): OAuth desktop PKCE + pendengar loopback, refresh token hanya di `secret_store` (`gmail_refresh_token`) | [remote.md](remote.md) |
| `google_drive.py` | Klien Drive REST (25d.5): token akses dari `google_oauth`, ekspor berkas native, batas ukuran, catatan audit tanpa token | [remote.md](remote.md) |
| `drive_picker.py` | Halaman Picker loopback sekali pakai di 127.0.0.1 (port acak atau `WORKS_PICKER_PORT`), nonce di header, cek Host/Origin | [remote.md](remote.md) |
| `gmail_client.py` | Klien Gmail API tipis (httpx): profil, riwayat masuk, baca surat, kirim balasan, tandai dibaca | [remote.md](remote.md) |
| `routers/schedule.py` | API tugas terjadwal, riwayat, pratinjau, dan notifikasi (+ stream desktop) | [api-endpoints.md](api-endpoints.md) |
| `store/jobs.py` | Tabel `scheduled_jobs`, `job_runs`, `notifications` | [scheduler.md](scheduler.md) |
| `subagents.py` | Subagent paralel: katalog tool, izin = profil ∩ dipilih ∩ induk, tool `delegate`, thread pool, needs_approval, deadline/cancel | [subagents.md](subagents.md) |
| `routers/subagents.py` | API pengaturan, profil (checklist tool), katalog tool, dan riwayat subagent | [api-endpoints.md](api-endpoints.md) |
| `store/subagent_proposals.py` | Antrean usulan profil subagen (tabel `subagent_profile_proposals`): validasi dengan aturan profil, maks 3 terbuka, penolakan diingat, `create` hanya dari rute pemilik (profil selalu mati) | [subagents.md](subagents.md) |
| `store/subagents.py` | Tabel `subagent_profiles`, `subagent_settings`, `subagent_runs`; profil bawaan (seed sekali, bisa diubah/reset) | [subagents.md](subagents.md) |
| `secret_patterns.py` | Pola rahasia + nama rahasia Works (15.13-b): detektor `find_secrets` (impor skill, gerbang supervisor) dan larangan memetakan rahasia aplikasi ke env server MCP/plugin; modul netral karena `supervisor/` tak boleh diimpor dari luar | [secrets.md](secrets.md) |
| `secret_store.py` | Rahasia/API key dari GUI: Fernet, master key di Windows Credential Manager, GUI menang atas `.env`, tanpa nilai di API/audit/backup | [secrets.md](secrets.md) |
| `routers/secrets.py` | API status/isi/hapus/uji rahasia | [api-endpoints.md](api-endpoints.md) |
| `store/recovery.py` | Pemulihan database rusak (T16-19): deteksi galat `malformed`, pilih backup `.db` sehat terbaru, pindahkan berkas rusak jadi `works.db.korup-<tanggal>`, pasang ulang rahasia yang terselamatkan dari byte berkas (hanya yang terdekripsi master key) | [database.md](database.md) |
| `store/maintenance.py` | Backup konsisten `VACUUM INTO` dan penyapu blob yatim di `files/` (jalan sekali saat start, dengan masa tenggang) | [database.md](database.md) |
| `store/checkpoints.py` | Checkpoint berkas tanpa git (15.1-d): `snapshot` menyalin berkas target ke blob ber-hash sebelum `write_file`/`edit`/`apply_patch`/`run_shell`; `prune` (30 hari atau 2 GB) | [tools-and-permissions.md](tools-and-permissions.md) |
| `store/retention.py` | Retensi otomatis: pangkas tabel log/riwayat menurut umur (audit_log lewat pencopotan pemicu dalam satu transaksi), backup lama, berkas sementara `works-*`; dijalankan saat start dan harian | [database.md](database.md) |
| `store/usage_calls.py` | Biaya per panggilan provider (14c-3, KI-2): satu baris per panggilan di `usage_calls` (konteks origin/run/percakapan dari `request_context`), agregat per tool, rincian giliran, biaya bulan berjalan untuk 22.6-d; menulis baris `usage_call_style` (migrasi 0078) di transaksi yang sama | [database.md](database.md) |
| `style_stats.py` | Statistik gaya (25.7, asal 22.3-d): `note_turn` menaruh level Answer/Coding giliran ke konteks biaya; `stats(conversation_id)` = rata-rata token keluaran per giliran per level (percakapan ini dan 7 hari UTC, hanya `level_known=1`), perkiraan hemat `estimated` (Terse via `catalog/style_ratio.json`, Coding rules terhadap `off`) dan biaya hemat; dipakai `GET /api/usage/style` | [database.md](database.md) |
| `store/tool_checkpoints.py` | Checkpoint langkah tool lokal yang galat (14c-5, AS-41, migrasi 0077): nama, argumen penuh tanpa `secrets`, tingkat, izin dipakai, taint; klaim atomik `failed` -> `retrying` -> `done`, retensi 7 hari; `RETRYABLE` menolak mesin CLI/MCP | [database.md](database.md) |
| `store/bundle.py` | Backup lengkap ZIP (`works.db` + `files/`, tanpa kompresi) dan pemulihannya; nama entri ZIP divalidasi | [database.md](database.md) |
| `providers/base.py` | Antarmuka `ProviderAdapter` (`stream`, `generate`), `TurnRequest`, `Delta`, `GenerateResult`, mode tool (`auto`/`none`/`any`) | [providers.md](providers.md) |
| `providers/messages.py` | Pesan netral (dict JSON: `text`, `file`, `inline`, `tool_call`, `tool_result`, `provider_data` opak) | [providers.md](providers.md) |
| `providers/tools.py` | `FunctionDeclaration` dan `Tool` netral (pengganti `google.genai.types` di deklarasi tool) | [providers.md](providers.md) |
| `providers/schema.py` | `to_json_schema`: skema tool gaya Gemini (`OBJECT`) -> JSON Schema | [providers.md](providers.md) |
| `providers/errors.py` | `ProviderError` dan `classify_error` (quota/transient/permanent) | [providers.md](providers.md) |
| `providers/gemini.py` | `GeminiAdapter`: satu-satunya penerjemah pesan/tool netral <-> tipe SDK Gemini | [providers.md](providers.md) |
| `providers/common.py` | Bagian bersama adapter HTTP: SSE, pemetaan galat HTTP/transport ke `ProviderError`, bentuk telemetri, pasangan id tool, skema terstruktur | [providers.md](providers.md) |
| `providers/openai_compat.py` | `OpenAICompatAdapter` (Chat Completions): Groq, OpenRouter, Ollama, LM Studio, vLLM | [providers.md](providers.md) |
| `providers/anthropic.py` | `AnthropicAdapter` (Messages API): streaming SSE, tool use, keluaran terstruktur lewat tool paksa | [providers.md](providers.md) |
| `conversation_status.py` | Lampu status sidebar (idle/generating/awaiting/unread) + penyapu status basi | [conversation.md](conversation.md) |
| `pending_tool_calls.py` | Discovery scoped/whitelist questions + validasi parent/path/leaf (282-FE2); wrapper RPC R02 untuk replace generation, claim/release berpagar, finalisasi atomik, dan receipt replay `ask_user_question` | [conversation.md](conversation.md), [database.md](database.md) |
| `pending_expiry.py` | 14c-4 (AS-44): penyapu 30 dtk yang menutup izin kedaluwarsa (`expire_pending` satu fungsi, idempoten lewat klaim lease): pesan "not run", baris Expired, notifikasi desktop/Telegram, WhatsApp lewat pengirim (14c-4b: dikirim dari `expire_pending`, jadi sekali per izin dari penyapu maupun pembacaan) | [conversation.md](conversation.md) |
| `rollback.py` | Rollback giliran dari checkpoint (15.1-e): `list_turns`, `diff_for`, `restore` (checkpoint `rollback` agar bisa diurungkan; hanya folder `readwrite` yang masih diizinkan) | [tools-and-permissions.md](tools-and-permissions.md) |
| `approval_policy.py` | Kebijakan persetujuan (15.1-f): blocklist keras di kode, aturan regex izinkan/tolak, izin sesi, dan batas waktu kartu; urutan keputusan di docstring | [tools-and-permissions.md](tools-and-permissions.md) |
| `approval_rule_card.py` | Aturan dari kartu izin (26.2): validasi kartu, pola glob menjadi regex berjangkar, cakupan folder, saran dan pratinjau | [tools-and-permissions.md](tools-and-permissions.md) |
| `smart_approval.py` | Smart approval (15.1-g, 26b.2): penilai risiko `fast` (peran `light`, `{"risk":"low"}`) atau `decision` (Gemini Decision `choice` `low`/`medium`/`high` lewat peran `decide`, ambang preset Strict 0,95 / Normal 0,85 / Relaxed 0,75, redaksi rahasia + input untrusted terpisah, jatuh ke `light` bila peran `decide` kosong); mati bawaan | [tools-and-permissions.md](tools-and-permissions.md) |
| `process_manager.py` | Proses latar (15.1-h): `run_shell background=true` dan tool `process_manage`; maks 4 `shell` + 1 `agent` bersamaan, buffer 1 MB, notifikasi selesai tanpa teks perintah, mode `argv` tanpa shell + prompt via stdin (15.13-d), catatan PID untuk membunuh proses yatim saat start, Job Object di Windows agar berhenti bersih | [tools-and-permissions.md](tools-and-permissions.md) |
| `shell_output.py` | Ringkas output shell > 8.000 karakter dengan peran `light` (cadangan: kutipan awal + akhir); output utuh disimpan di `files/shell-output/` 30 hari (15.1-j) | [tools-and-permissions.md](tools-and-permissions.md) |
| `web_extract.py` | `web_extract`: halaman web publik -> teks (trafilatura/pypdf) dengan pagar SSRF (alamat publik saja, dipin, redirect diperiksa per hop) dan batas 10 MB / 30 dtk / 100.000 karakter (15.2-c) | [tools-and-permissions.md](tools-and-permissions.md) |
| `image_edit.py` | Edit gambar lewat jalur `IMAGE_GEN` (15.2-f): deteksi permintaan edit (kata kerja edit, bukan pertanyaan), sumber = gambar terlampir atau gambar buatan Works di pesan asisten terakhir | [architecture.md](architecture.md) |
| `compaction.py` | Kompaksi konteks (15.3-c): `prune_tool_results` (pangkas hasil tool/gambar lama di loop agent), `compact_conversation` (`/compact <fokus>`), `visible_history` | [context-manager.md](context-manager.md) |
| `key_pool.py` | Pool kunci per provider (15.3-e, 25.6): batas 50 kunci (utama + 49 tambahan), rotasi round-robin/priority, cooldown 429 (`Retry-After` atau 60 dtk, maks 1 jam, di memori), nonaktif 401/402 (tersimpan sampai diperbaiki), pemulihan otomatis saat rahasia diganti, serta metrik proses per kunci (`calls`, `tokens`, `last_error_code`, `cooldown_until`, `hint` `…abcd`) lewat `public_keys()` | [providers.md](providers.md) |
| `learning_quota.py` | Jatah panggilan pembelajaran latar per hari (15.3-f; sejak 1.9.0 bawaan -1 = tanpa batas, 0 = mati; pemakaian tetap dicatat): `try_consume`, `status`, `set_limit`; dipakai pembelajaran latar 15.4 | [providers.md](providers.md) |
| `session_search.py` | Pencarian lintas percakapan untuk tool `session_search` (15.4-a): FTS pesan + ringkasan, dengan redaksi rahasia | [memory.md](memory.md) |
| `learning_turn.py` | Satu pintu pembelajaran pasca-giliran (21.5): tinjauan belajar + ekstraksi memori di thread latar untuk jalur stream DAN resume; hanya giliran pemilik, bukan incognito/side chat; `update_frame` menunggu hasilnya (maks. 6 dtk) untuk frame SSE `learning_update` | [memory.md](memory.md) |
| `learning_habits.py` | Tinjauan kebiasaan berkala (1.9.0): tiap 30 menit saat idle dan ≥ 10 pesan pengguna baru, pola kerja disimpan sebagai memori otomatis (maks 3); antrean diproses batch tertua dulu (21.5); mode agresif: tinjauan penutup setelah idle 15 menit dengan ≥ 3 pesan | [memory.md](memory.md) |
| `learning.py` | Review latar untuk belajar sendiri (15.4-b, 1.9.0): pemicu (koreksi, pulih, gagal, menang, multi-langkah; mode agresif 21.5: sinyal identitas/preferensi dan berkala), sakelar `learning_mode` off/standar/agresif, kuota `learning_quota` (terpakai setelah model berhasil), role `light`; memori disimpan otomatis (bisa di-Undo), calon skill hanya diajukan ke supervisor | [memory.md](memory.md) |
| `routers/learning.py` | `/api/learning*`: pengaturan, kuota, dan antrean usulan (15.4-b) | [api-endpoints.md](api-endpoints.md) |
| `injection_scan.py` | Pola injeksi teks + `injection_lines` (15.4-d); satu sumber untuk gerbang supervisor dan pemindaian teks sumber (`/learn`, `AGENTS.md`) | [memory.md](memory.md) |
| `learn.py` | `/learn <folder|URL>` (15.4-d): kumpulkan teks sumber (batas jumlah/ukuran, lewati rahasia), pindai `gates.injection_lines`, minta model `light` satu skill, simpan sebagai usulan `pending` | [memory.md](memory.md) |
| `memory_curator.py` | Curator memori mingguan (15.4-c): tandai basi 14 hari, arsip 30 hari (hanya memori agent/extraction berpenting < 5), snapshot + undo, usulan gabung duplikat (Jaccard) yang butuh persetujuan | [memory.md](memory.md) |
| `activity.py` | Penanda aktivitas terakhir (dipanggil `run_manager`); curator hanya jalan saat idle >= 10 menit (15.4-c) | [memory.md](memory.md) |
| `routers/curator.py` | `/api/curator*`: ringkasan, sakelar, jalankan sekarang, pulihkan run, antrean gabung duplikat (15.4-c) | [api-endpoints.md](api-endpoints.md) |
| `personal.py` | Dokumen pribadi (15.4-e): About me (boleh diubah agent lewat `about_me_update`, terbatas dan dipindai injeksi) dan Persona (hanya pengguna), versi + selisih, kembalikan versi, `prompt_block()` | [memory.md](memory.md) |
| `routers/personal.py` | `/api/personal*`: baca, simpan, riwayat dengan selisih, kembalikan versi (15.4-e) | [api-endpoints.md](api-endpoints.md) |
| `project_instructions.py` | `AGENTS.md`/`CLAUDE.md` dari folder diizinkan (15.4-f): opt-in per folder, dipindai `injection_scan` setiap dibaca (injeksi = ditolak), disamarkan, dipotong, `prompt_block()` | [memory.md](memory.md) |
| `work_mode.py` | Mode pengerjaan Manual/Plan/Auto per percakapan (Fase 18.1): simpan, mode terakhir, pewarisan (kanal jauh selalu manual); penegakan di `approval_policy` menyusul (18.2, 18.4) | [tools-and-permissions.md](tools-and-permissions.md) |
| `plan_mode.py` | Penegakan mode Plan (Fase 18.2): `filter_tools` (tool berefek samping tidak ditawarkan), `blocked` (dispatcher pusat dan `_execute_approved` menolak `plan_mode_blocked`, subagen mewarisi), `SYSTEM_NOTE` | [tools-and-permissions.md](tools-and-permissions.md) |
| `tools_secret.py` | Tool `request_secret` dan kartu rahasia (Fase 26.3): nilai dikirim UI langsung ke `POST /api/secrets/requests/{id}`; model hanya menerima `secret:<name>` atau `cancelled` | [tools-and-permissions.md](tools-and-permissions.md) |
| `tools_connect.py` | Tool `request_connection` dan kartu Connect (Fase 26c): keadaan dibaca dari server; hanya kanal desktop; nilai env tidak pernah masuk kartu atau audit | [tools-and-permissions.md](tools-and-permissions.md) |
| `tools_plan.py` | Tool `propose_plan` dan kartu Rencana (Fase 18.3): hanya di Plan dan agent utama; empat pilihan (Run in Manual, Run in Auto, Revise, Cancel); menyetujui hanya mengganti mode, tidak memberi izin | [tools-and-permissions.md](tools-and-permissions.md) |
| `auto_mode.py` | Penegakan mode Auto (Fase 18.4): `allows` memutuskan aksi berkas/shell yang jalan tanpa kartu (semua syarat: folder izin biasa, tanpa secrets/hook, tanpa kata kerja berisiko/jaringan, checkpoint siap, penilai `light` = low); dipanggil dari `tools_local.request_approval` setelah blocklist dan aturan | [tools-and-permissions.md](tools-and-permissions.md) |
| `job_envelope.py` | Jadwal dengan izin di depan (Fase 18.5b): amplop {folder baca/tulis, tool, pola shell, batas aksi} disetujui sekali di depan, terikat hash isi job; `allows` memutuskan aksi tanpa kartu di dalam amplop, `granted` memberi akses luar folder biasa, `status/set/approve/clear` | [tools-and-permissions.md](tools-and-permissions.md) |
| `routers/project_instructions.py` | `/api/project-instructions`: daftar folder + status berkas, nyalakan/matikan (15.4-f) | [api-endpoints.md](api-endpoints.md) |
| `routers/work_mode.py` | `GET/PUT /api/conversations/{id}/mode` dan `GET/PUT /api/work-mode/settings` (Fase 18.1): mode per percakapan dan mode terakhir; hanya desktop | [tools-and-permissions.md](tools-and-permissions.md) |
| `tools_todo.py` | Tool `todo` (15.5-a): daftar langkah per percakapan, divalidasi (maks 20 butir, satu `in_progress`), disamarkan; hanya agent utama di percakapan tersimpan, bukan subagent | [tools-and-permissions.md](tools-and-permissions.md) |
| `goal.py` | `/goal` (15.5-b): tujuan lintas giliran per percakapan; fase, hakim `light` per giliran (`judge_after_turn`), batas 30 langkah / 200.000 token, blok prompt tujuan aktif | [tools-and-permissions.md](tools-and-permissions.md) |
| `routers/goal.py` | `GET/PUT/DELETE /api/conversations/{id}/goal` (15.5-b) | [api-endpoints.md](api-endpoints.md) |
| `routers/session_state.py` | `GET /api/conversations/{id}/session-state` (14b-L L1.2): subagen, tugas latar, todos, goal, preferensi tersimpan dari tabel yang ada | [api-endpoints.md](api-endpoints.md) |
| `proactive.py` | Proactive check (15.5-d): ringkasan keadaan lokal tanpa model, satu panggilan `light` berkuota memutuskan perlu notifikasi atau tidak; jam aktif, idle, interval, dedup | [memory.md](memory.md) |
| `routers/proactive.py` | `/api/proactive*`: status, pengaturan, periksa sekarang (15.5-d) | [api-endpoints.md](api-endpoints.md) |
| `webhooks.py` | Webhook masuk (15.5-e): token acak per hook (hash SHA-256, banding waktu tetap), pembatas laju per hook dan kegagalan per sumber, payload sebagai data tidak tepercaya, run di kanal `webhook`, notifikasi hasil | [remote.md](remote.md) |
| `routers/hooks.py` | `/api/hooks*`: pengelolaan (token sesi) dan pemicu `POST /api/hooks/{id}` (token hook) (15.5-e) | [api-endpoints.md](api-endpoints.md) |
| `background.py` | Tugas latar (15.5-f): `/bg` (sesi agent penuh di percakapan baru, diawasi, hasil jadi notifikasi + Inbox) dan `delegate` background (subagent paralel di thread dengan event pembatalan sendiri, hasil jadi percakapan baru); maks 3 aktif | [subagents.md](subagents.md) |
| `routers/background.py` | `/api/background*`: mulai, daftar, batalkan, tandai dibaca (15.5-f) | [api-endpoints.md](api-endpoints.md) |
| `workflows.py` | Workflow yang bisa dilanjutkan (15.5-g): definisi JSON (langkah `agent`/`approval`), run dengan snapshot + hasil per langkah yang disimpan, driver per run, `recover()` saat start, approve/reject/resume/cancel | [scheduler.md](scheduler.md) |
| `routers/workflows.py` | `/api/workflows*`: definisi, jalankan, kendali run (15.5-g) | [api-endpoints.md](api-endpoints.md) |
| `tool_hooks.py` | Hooks pre/post tool (15.5-h): skrip lokal yang disetujui pemilik (hash berkas), argv tanpa shell, lingkungan minimal, batas waktu; keputusan hanya `block`/`ask` (allow diabaikan); `before`/`after` dipanggil dispatcher agentik, `forcing_approval` memaksa kartu | [tools-and-permissions.md](tools-and-permissions.md) |
| `routers/tool_hooks.py` | `/api/tool-hooks*`: sakelar, buat, setujui, matikan, uji, hapus (15.5-h) | [api-endpoints.md](api-endpoints.md) |
| `tools_schedule.py` | Tool `schedule_manage` (15.5-c): `list`/`get` langsung; `pause`/`resume`/`run_now`/`delete` lewat kartu persetujuan (`tools_local.request_approval`), dijalankan `apply` setelah disetujui; tidak untuk subagent | [tools-and-permissions.md](tools-and-permissions.md) |
| `tools_send.py` | Tool `send_message` (15.6-c): teks/berkas/suara hanya ke RUTE percakapan yang sedang berjalan (tanpa argumen tujuan; argumen tujuan ditolak); teks langsung, berkas lewat kartu persetujuan; Telegram lewat gateway, kanal lain berupa notifikasi aplikasi | [tools-and-permissions.md](tools-and-permissions.md) |
| `favicon.py` | Favicon sumber web lewat backend lokal (11.2w): validasi domain, IP publik dipin, redirect terbatas, deteksi gambar dari isi, cache disk positif/negatif | [web-search-citations.md](web-search-citations.md) |
| `routers/favicon.py` | `GET /api/favicon?domain=` (11.2w) | [api-endpoints.md](api-endpoints.md) |
| `routers/usage.py` | `GET /api/usage`: pemakaian per hari dan model untuk pane Usage (15.3-f) | [api-endpoints.md](api-endpoints.md) |
| `routers/tool_steps.py` | `POST /api/conversations/{id}/tool-steps/{call_id}/retry`: Retry satu langkah tool yang galat (14c-5) | [api-endpoints.md](api-endpoints.md) |
| `resume_guard.py` | Validasi state jeda sebelum dilanjutkan | [conversation.md](conversation.md) |
| `ask_user_args.py` | Sanitasi argumen tool `ask_user_question` | [conversation.md](conversation.md) |
| `approval_card.py` | Kontrak kartu keputusan 14b.B2 (murni): `kind`, id/tone opsi, `detail` terstruktur, `target`, `reason`, `expires_at`, penanda perintah destruktif; dipakai `tools_local.approval_question`, `tools_plan`, `ask_user_args`, `pending_tool_calls` | [api-endpoints.md](api-endpoints.md) |

## Prompt, planner, model
| Modul | Peran | Dokumen |
|---|---|---|
| `response_planner.py` | Planner 4.1.0 deterministik (target panjang prosa Phase 291): kebijakan rich/legacy, panjang terpisah dari tingkat bahasa, kontrak kebutuhan, visual/artifact/kode/klarifikasi; jalur legacy 3.36.0 tetap untuk rollback | [prompt-engineering.md](prompt-engineering.md), [response-guidance.md](response-guidance.md) |
| `response_profile.py` | Profil respons (compact/standard/deep) berbasis bukti | [response-guidance.md](response-guidance.md) |
| `explicit_limits.py` | Batas keluaran eksplisit pengguna (mis. "maksimal 3 kalimat") | [response-guidance.md](response-guidance.md) |
| `prompt_builder.py` | Rakit instruksi sistem + konteks + data RAG + aturan gaya | [prompt-engineering.md](prompt-engineering.md) |
| `response_outline.py` | Phase 281C-BE: katalog judul ID/EN dari optional_sections, gate default-off, hint H2 kondisional, validasi metadata checkpoint publik; tidak memanggil provider | [response-segments.md](response-segments.md) |
| `plan_conformance.py` | Phase 288: pemeriksa deterministik celah kapabilitas jawaban vs `ResponsePlan` (diagram ASCII, code block, artifact_hint, tabel perbandingan) |
| `capability_repair.py` | Phase 288: satu perbaikan terarah sebelum finalisasi -- artifact hilang lewat tool render paksa (`mode=ANY`), teks hilang lewat satu panggilan "tulis hanya bagian yang hilang"; flag `AI_CAPABILITY_REPAIR` |
| `artifact_tools.py` | Phase 287: tool `render_*` (table, chart, quiz, diagram, comparison, options, steps) dengan skema dari model Pydantic artifact, validasi argumen, teks pengganti prompt; flag `AI_ARTIFACT_TOOLS` (default off) |
| `prompt_modules.py` | Phase 286: pecah instruksi dinamis rich menjadi modul bernama (lossless) dan pilih yang relevan per giliran + blok RENCANA GILIRAN INI | [prompt-engineering.md](prompt-engineering.md) |
| `gemini_client.py` | Klien Gemini: streaming agentik, fallback, tool loop, jeda | [gemini-client.md](gemini-client.md) |
| `model_registry.py` | Registry model per kelas tugas, anggaran keluaran, rollback | [gemini-client.md](gemini-client.md) |
| `response_habit.py` | Kebiasaan ringkas per pengguna; ambang rich lebih tinggi, tidak menghitung bahasa sederhana, cache terpisah kebijakan | [response-guidance.md](response-guidance.md) |
| `explain_notes.py` | Catatan Explain (kartu samping paragraf kompleks): pass kedua best-effort, validasi, simpan ke `message_explain_notes`; kill switch `AI_EXPLAIN_NOTES=off` | [database.md](database.md) |
| `calc_functions.py` | Calc v2 (2a): fungsi spreadsheet HURUF BESAR untuk rumus interaktif (`FACT NCR NPR NPV PMT FV PV`, deret/statistik, matriks `DET TRACE MAT INV MATMUL SOLVE`), identik dengan `lib/calc/functions.ts` frontend; dipakai validator (`calc_model`) dan evaluator nilai awal (`calc_tool`) | [response-guidance.md](response-guidance.md) |
| `calc_tool.py` | Calc v2: tool `define_calculation` (skema JSON dipaksa), `CalcSession` (validasi + nilai awal + token siap-salin `[[val:id|nilai]]`), evaluator float terbatas, `format_number`, `fence_text`, pemulihan `repair_model` (2 percobaan, bawa galat; juga bila model tool tak menutup semua token); skema `scenarios`; `closing_text` (kartu otomatis), `sign_errors`; flag `AI_CALC_TOOL=off` | [response-guidance.md](response-guidance.md) |
| `calc_model.py` | Model kalkulasi rumus interaktif: teks prompt blok ```calc, pemicu `wants_calc`, validasi (whitelist `safe_math`), analisis telemetri; kill switch `AI_CALC_MODEL=off` | [response-guidance.md](response-guidance.md) |

## Quality gate & sumber
| Modul | Peran | Dokumen |
|---|---|---|
| `quality_gate.py` | Gate adaptif direct/verify/high-risk-buffered + repair; depth_shortfall rich hanya telemetry pada teks final, tanpa repair tambahan | [quality-gate.md](quality-gate.md) |
| `calculation_verifier.py` | Verifikasi perhitungan pada jawaban model | [quality-gate.md](quality-gate.md) |
| `citation_policy.py` | Validator sitasi harus menunjuk sumber nyata | [web-search-citations.md](web-search-citations.md) |
| `currentness.py` | Deteksi jawaban yang bergantung kondisi saat ini | [quality-gate.md](quality-gate.md) |
| `source_policy.py` | Kebijakan sumber web bertingkat | [web-search-citations.md](web-search-citations.md) |
| `source_reconciliation.py` | Pilih berkas multi-file tanpa menebak; Phase 294 mencatat konflik angka/currentness sumber riset tanpa memilih pemenang | [file-extraction.md](file-extraction.md), [web-search-citations.md](web-search-citations.md) |
| `ascii_repair.py` | Phase 290: perbaikan deterministik blok ```text (tab, glyph, perataan kotak terverifikasi, rantai > 80 kolom) + `TextFenceBuffer` yang menahan blok sampai pagar penutup di `ResponseFinalizer`; flag `AI_ASCII_REPAIR` | [quality-gate.md](quality-gate.md), [response-segments.md](response-segments.md) |
| `text_visual_check.py` | Pemeriksa visual teks (hitungan saja) | [quality-gate.md](quality-gate.md) |
| `safe_math.py` | Validasi ekspresi matematika dari model | [quality-gate.md](quality-gate.md) |
| `secret_redaction.py` | Redaksi kunci/kredensial di input sebelum ke model | [security-model.md](security-model.md) |
| `response_telemetry.py` | Telemetri respons tanpa isi pengguna, termasuk ID kebutuhan kedalaman yang hilang dengan allowlist | [architecture.md](architecture.md), [quality-gate.md](quality-gate.md) |

## Tools (function calling)
| Modul | Peran | Dokumen |
|---|---|---|
| `tools_reminders.py` | Tool pengingat pribadi (staging + apply) | [architecture.md](architecture.md) |
| `tools_web_search.py` | Tool web & image search (Tavily) | [web-search-citations.md](web-search-citations.md) |
| `tools_calculator.py` | Kalkulator deterministik read-only | [architecture.md](architecture.md) |
| `tools_ask_user_question.py` | Deklarasi tool pertanyaan klarifikasi | [conversation.md](conversation.md) |
| `web_search.py` | Klien Tavily | [web-search-citations.md](web-search-citations.md) |
| `action_decisions.py` | Klaim atomik keputusan approve/reject action (idempoten) | [architecture.md](architecture.md) |

## Respons, artifact, berkas
| Modul | Peran | Dokumen |
|---|---|---|
| `response_segments.py` | Segmen respons berurutan protokol v2 | [response-segments.md](response-segments.md) |
| `stream_filter.py` | Filter tag artifact pada stream token | [response-segments.md](response-segments.md) |
| `artifacts.py` | Parse & validasi artifact (widget) dari jawaban | [architecture.md](architecture.md) |
| `schemas.py` | Model Pydantic/dataclass: request, artifact, hasil rute | [architecture.md](architecture.md) |
| `pdf_isolation.py` | Render PDF di subproses (`pdf_worker.py`) dengan batas waktu, konkurensi, ukuran konten, dan env aman (Phase 269) | [architecture.md](architecture.md), [environment.md](environment.md) |
| `pdf_worker.py` | Proses pekerja render PDF: stdin JSON -> stdout byte PDF; hanya mengimpor `document_export` (tanpa rahasia) | [architecture.md](architecture.md) |
| `document_export.py` | Markdown → PDF/Word (tanpa HTML mentah, tanpa sumber daya jarak jauh) | [architecture.md](architecture.md) |
| `table_export.py` | Tabel → Excel | [architecture.md](architecture.md) |
| `file_extraction.py` | Kontrak ekstraksi berkas, kesiapan baca | [file-extraction.md](file-extraction.md) |
| `chat_files.py` | Simpan lampiran chat (bucket `chat-uploads`) | [file-processing.md](file-processing.md) |
| `chat_file_memory.py` | Ingatan berkas per percakapan, buka berkas lama | [file-processing.md](file-processing.md) |
| `file_uri_tokens.py` | Token HMAC untuk referensi berkas Gemini terikat pengguna (Phase 276; opt-in `FILE_URI_SIGNING_SECRET`) | [security-model.md](security-model.md), [environment.md](environment.md) |
| `local_access.py` | Kunci akses backend lokal (Fase 1b): `LocalAccessMiddleware` memeriksa `Host` loopback, `Origin` terdaftar, dan token Bearer `WORKS_API_TOKEN` (kecuali `/health`); gagal tertutup | [security-model.md](security-model.md) |
| `provider_router.py` | Provider sebagai data (tabel `providers`, `provider_models`, `role_routes`, `provider_usage`): adapter per model, `QuotaGuardedAdapter` (batas harian + pencatatan pemakaian), urutan model per peran | [providers.md](providers.md) |
| `request_context.py` | Id request untuk korelasi log (Phase 272): `RequestIdMiddleware` (header `X-Request-ID`, ContextVar) + `LogRecord.request_id`; penghitung panggilan provider per giliran `begin_provider_call_count`/`record_provider_call`/`provider_call_purpose` -> telemetry `provider_calls` (Phase 284) | [error-handling.md](error-handling.md), [architecture.md](architecture.md) |
| `url_fetch.py` | Unduh `file_url` dengan daftar host diizinkan | [file-processing.md](file-processing.md) |
| `storage_utils.py` | Unggah gambar AI ke bucket `ai-generated` | [architecture.md](architecture.md) |
| `account_memory.py` | Memori preferensi akun lintas chat | [account-memory.md](account-memory.md) |
| `memory_routes.py` | API memori preferensi (lihat/ubah/hapus/undo) | [account-memory.md](account-memory.md) |
# Phase 292

| `tree_mode.py` | Flag `AI_CONVERSATION_TREE` (menyala bawaan sejak Fase 12; `off` = jalur linear) | [conversation.md](conversation.md), [environment.md](environment.md) |
| `side_chat.py` | Side Chat /btw: riwayat, heuristik pengalihan ke main chat, validasi dan penyimpanan pin | [api-endpoints.md](api-endpoints.md) |
| `routers/side_chat.py` | Endpoint tab Side Chat (`GET/POST /api/conversations/{id}/side-chats`, `PATCH/DELETE …/side-chats/{sid}`) | [api-endpoints.md](api-endpoints.md) |
| `context_usage.py` | Pemakaian konteks percakapan (perkiraan token jalur aktif, batas dan nama model) untuk `GET .../context` | [api-endpoints.md](api-endpoints.md) |
| `store/chapters.py` | Chapter percakapan (judul pada pesan asisten): `put`, `remove`, `for_path` | [api-endpoints.md](api-endpoints.md) |
| `routers/ui_settings.py` | `GET/PUT /api/ui-settings` (developer mode, peringatan Auto, tampilan aktivitas tool) | [api-endpoints.md](api-endpoints.md) |
| `routers/conversation_tree.py` | Endpoint aktivasi cabang dan fork jalur pesan | [api-endpoints.md](api-endpoints.md) |

# Phase 294 — Riset Mendalam B


## QA hook diagram (Phase 281C-DIAGRAM-QA)

Test `Backend/ai/test_drawing_diagram_hook.py` menjalankan actual SDK function-call render_diagram, validasi dan finalizer/SSE/persist normal-resume v1/v2 dengan adapter provider fake. Ini test, bukan modul aplikasi pada tabel inventory. Acceptance producer stage `drawing_diagram` tetap NOT_IMPLEMENTED; artifact existing tervalidasi lokal. Rincian di [response-segments.md](response-segments.md) dan [gemini-client.md](gemini-client.md).

## R01 — instrumentasi producer diagram

`gemini_client.py` memancarkan marker start/end hanya untuk declared render_diagram. `chat_pipeline/finalize.py` memakai iterator penerjemah bersama dan stage_log normal/resume; `response_segments.py`/`stream_filter.py` menginstrumentasi parser header/tag existing, bukan membuat parser status lain. API feed kompatibel; pipeline memakai iter_accept_* agar validator belum berjalan saat status yielded. Filter v1 juga mengekspos jumlah karakter tail terpotong untuk fallback aman final/persist. Test `Backend/ai/test_drawing_diagram_hook.py` kini acceptance R01, termasuk time-before-work dan truncation; paragraf QA sebelumnya adalah snapshot historis.

## R06 - harness integrasi live

Harness manual `scripts/manual/r06_integrated_e2e.py` menguji Auth/PostgREST/Storage/Realtime proyek uji: chat legacy/v1/v2, arsip dua tab, attachment, tree, ask-user, riset restart/cancel/fencing, ekspor, isolasi user, dan cleanup. Provider selalu tiruan; cara menjalankan dan batas target ada di [live-verification-runbook.md](live-verification-runbook.md).
