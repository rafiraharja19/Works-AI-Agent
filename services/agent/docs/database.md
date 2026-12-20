# Database Works (SQLite lokal)

Sejak Fase 1a semua data tinggal di laptop pengguna: satu file SQLite (mode WAL) dan folder `files/` di `%APPDATA%\Works`.
Tidak ada Supabase, RLS, atau `user_id`: aplikasi dipakai satu orang. Dokumen database lama (Postgres) ada di
[history/database-postgres.md](history/database-postgres.md) sebagai catatan sejarah.

## Lokasi
| Item | Lokasi | Env |
|---|---|---|
| Database | `%APPDATA%\Works\works.db` (+ `-wal`, `-shm`) | `WORKS_DB_PATH` (atau `:memory:` untuk test) |
| Lampiran chat | `files/chat-uploads/<conversation_id>/<file_id>` | `WORKS_FILES_DIR` |
| Gambar AI | `files/ai-generated/<conversation_id>/<uuid>.png`; incognito di `.../incognito/` | `AI_IMAGE_INCOGNITO_RETENTION_HOURS` |

## Lapisan `store/`
| Berkas | Isi |
|---|---|
| `store/schema.sql` | Skema dasar (versi 1): `conversations`, `messages`, `pending_tool_calls`, `pending_tool_call_receipts`, `chat_files`, `account_preferences`, `message_explain_notes` (kolom `notes` maks 256 KB sejak migrasi 0071; tiap catatan punya `versions`/`current`/`origin`, 7.9b-1), `side_chats`, `action_decisions`, `research_jobs`, `personal_reminders`, beserta trigger |
| `store/migrations/0002_providers.sql` | Fase 2: `providers`, `provider_models`, `role_routes`, `provider_usage` (lihat [providers.md](providers.md)) |
| `store/migrations/0003_agent_tasks.sql` | Fase 3: `agent_tasks`, `agent_events` (lihat [run-manager.md](run-manager.md)) |
| `store/migrations/0004_permissions_audit_mcp.sql` | Fase 4: `allowed_folders`, `audit_log` (append-only lewat trigger), `mcp_servers` |
| `store/migrations/0005_search_memory.sql` | Fase 6: `messages_fts` (FTS5, trigger), `agent_memories` + `agent_memories_fts`; vektor `agent_memory_vec` dibuat saat runtime bila sqlite-vec ada |
| `store/migrations/0006_skills.sql` | Fase 7: `agent_skills` (indeks), `agent_skill_proposals` (antrean), `agent_skill_versions` (rollback) |
| `store/migrations/0007_scheduled_jobs.sql` | Fase 5: `scheduled_jobs`, `job_runs`, `notifications` (0006 disisakan untuk skill, Fase 7) |
| `store/migrations/0008_subagents.sql` | Fase 5: `subagent_profiles`, `subagent_settings`, `subagent_runs` |
| `store/migrations/0009_subagent_tokens.sql` | Fase 5: kolom `subagent_runs.tokens` (pemakaian token tiap subagent) |
| `store/migrations/0010_secrets.sql` | Fase 8c-0: `secrets` (nilai terenkripsi; dikosongkan di backup) |
| `store/migrations/0011_response_feedback.sql` | Fase 8-API-1: `ai_response_feedback` (suka/tidak suka + komentar, satu baris per pesan, ikut terhapus dengan pesannya) |
| `store/migrations/0012_app_settings.sql` | Fase 8-API-2: `app_settings` (pengaturan umum JSON, mis. `max_tokens_per_task`) |
| `store/migrations/0014_plugins.sql` | Fase 11: `plugins` (terpasang + komponen yang dimiliki), `plugin_proposals` (antrean persetujuan) |
| `store/migrations/0015_registry.sql` | Fase 9.2: `registry_items`, `registry_versions` (satu aktif per nama), `judge_usage` (batas penilai) |
| `store/migrations/0016_skill_authoring.sql` | Fase 9.5: `skill_requests` (permintaan agent ke supervisor), tabel `skill_deleted` (hapus lunak) |
| `store/migrations/0017_tool_authoring.sql` | Fase 9.6a: kolom `skill_requests.item_kind` (skill atau tool) |
| `store/migrations/0021_approval_rules.sql` | Fase 15.1-f: `approval_rules` (aturan regex izinkan/tolak per jenis tool: `run_shell`, `file`, `mcp_call`; bisa dinonaktifkan) |
| `store/migrations/0022_cache_usage.sql` | Fase 15.3-b: `provider_usage.cached_tokens` dan `cache_write_tokens` (token cache prompt per provider dan hari) |
| `store/migrations/0023_compact_upto.sql` | Fase 15.3-c: `conversations.compact_upto` (pesan sampai batas ini tercakup ringkasan hasil `/compact` dan tidak dikirim sebagai riwayat) |
| `store/migrations/0024_model_override.sql` | Fase 15.3-d: `conversations.model_override` (model pilihan `/model` untuk satu percakapan; NULL = otomatis) |
| `store/migrations/0025_key_pool.sql` | Fase 15.3-e: `providers.extra_key_refs` (kunci tambahan, JSON) dan tabel `provider_key_state` (kunci yang dinonaktifkan 401/402: hanya referensi + alasan) |
| `store/migrations/0026_model_usage.sql` | Fase 15.3-f: `model_usage` (pemakaian per hari, provider, model: permintaan, token, cache, biaya daftar-harga, token tanpa harga) dan `learning_usage` (jatah panggilan pembelajaran latar per hari); dipangkas retensi seperti `provider_usage` |
| `store/migrations/0027_learning_proposals.sql` | Fase 15.4-b: `learning_proposals` (usulan memori/skill hasil tinjauan belajar latar; `pending`/`approved`/`rejected`) |
| `store/migrations/0028_memory_curator.sql` | Fase 15.4-c: `agent_memories.state` (`active`/`stale`/`archived`) + `state_changed_at`; `curator_runs` (snapshot untuk undo) dan `curator_merges` (usulan gabung duplikat) |
| `store/migrations/0029_personal_docs.sql` | Fase 15.4-e: `personal_docs` (isi terkini About me/Persona) dan `personal_versions` (riwayat: pengubah, waktu, percakapan; 50 terakhir per dokumen) |
| `store/migrations/0030_instruction_folders.sql` | Fase 15.4-f: `instruction_folders` (folder yang instruksi `AGENTS.md`/`CLAUDE.md`-nya dinyalakan pengguna; dihapus saat izin folder dicabut) |
| `store/migrations/0031_curator_promotion.sql` | Fase 15.4-g: `curator_runs.promoted_count` (jumlah memori yang dipromosikan per putaran) |
| `store/migrations/0032_todo_lists.sql` | Fase 15.5-a: `todo_lists` (satu daftar tugas per percakapan, JSON; ikut terhapus bersama percakapan) |
| `store/migrations/0033_conversation_goals.sql` | Fase 15.5-b: `conversation_goals` (satu tujuan per percakapan: teks, fase, langkah, token, batas, alasan hakim; ikut terhapus bersama percakapan) |
| `store/migrations/0034_webhooks.sql` | Fase 15.5-e: `webhooks` (hook masuk: nama, instruksi, hash token, menyala, terakhir dipicu, status, jumlah) |
| `store/migrations/0035_background_runs.sql` | Fase 15.5-f: `background_runs` (tugas latar: jenis, judul, percakapan hasil, status, galat, waktu, `seen_at`) |
| `store/migrations/0036_workflows.sql` | Fase 15.5-g: `workflows` (definisi) dan `workflow_runs` (snapshot langkah, posisi `current_step`, `results` per langkah, status, percakapan bersama) |
| `store/migrations/0047_agent_run_guard.sql` | Fase 15.12 (audit): `agent_runs.guard` = sidik jari `.git` repo utama (config, hooks, attributes, exclude) saat run dimulai; berubah setelah run → `repo_tampered`; tidak pernah keluar lewat API |
| `store/migrations/0048_vault.sql` | Fase 15.7-b: `vault_entries` (nama, domain, nilai terenkripsi dengan master key rahasia, waktu; tanpa nilai di API/audit). |
| `store/migrations/0049_skill_sources.sql` | Fase 15.8-d: `skill_sources` (url, subdir, label, hasil pemindaian terakhir). |
| `store/migrations/0050_import_items.sql` | Fase 15.8-e: `import_items` (antrean teks impor dari agent lain: agent, jenis, isi, status). |
| `store/migrations/0051_plugin_hooks.sql` | Fase 15.8-f: kolom `tool_hooks.plugin` (hook asal plugin ikut terhapus bersama plugin). |
| `store/migrations/0046_agent_run_merge.sql` | Fase 15.12-e: `agent_runs.merged_at`, `merged_into`, `merge_commit` (hasil run yang digabung ke cabang kerja lewat kartu terpisah) |
| `store/migrations/0045_agent_runs.sql` | Fase 15.12-c: `agent_runs` (delegasi ke agent coding eksternal: agent, repo, worktree id/jalur/cabang/commit dasar, `prompt_hash` dan judul tersamar tanpa prompt penuh, status `running`/`completed`/`failed`/`cancelled`/`interrupted`, ringkasan, `error_kind`, kode keluar, biaya, `seen_at`); run `running` menjadi `interrupted` saat backend mulai; ikut retensi `log_days` |
| `store/migrations/0044_activity_status.sql` | Fase 15.11-b: `seen_at` (belum dibaca) di `agent_tasks`, `job_runs`, `subagent_runs`, `workflow_runs` (`background_runs` sudah punya) dan `notifications.dedupe_key` dengan indeks unik parsial `(dedupe_key, channel)` agar notifikasi tugas latar idempoten; baris lama NULL |
| `store/migrations/0043_tool_compression_shadow.sql` | Fase 15.10-b: `model_usage.saved_tokens` (estimasi token yang akan dihemat kompresi, mode bayangan) dan `tool_compression_stats` (per hari dan jenis tool: panggilan, karakter teramati, karakter terhemat, `capped_chars` = bagian dari pemotongan daftar); ikut retensi harian |
| `store/migrations/0042_key_strategy.sql` | Fase 15.10-d: `providers.key_strategy` (`round_robin` bawaan / `priority`: kunci utama dulu); `upsert_provider` tidak menyentuhnya, setter terpisah `set_key_strategy` |
| `store/migrations/0041_catalog_image.sql` | Fase 15.9-d: `catalog_items.image` (citra sandbox pilihan item; divalidasi terhadap `executor.ALLOWED_IMAGES`, NULL = bawaan menurut runtime) |
| `store/migrations/0040_catalog_items.sql` | Fase 15.9-b: `catalog_items` (manifes sidecar per skill/server MCP/plugin: sumber, SHA, lisensi, hash isi, risiko, kategori/temuan, runtime, nama env, host API, ringkasan, `review_status` new/queued/approved/rejected; unik per jenis+nama+hash) |
| `store/migrations/0039_mcp_pins.sql` | Fase 15.9-d: `mcp_servers.pinned_command`, `pinned_version`, `tools_hash`, `reapproval` (pin saat disetujui; berubah = server mati sampai disetujui lagi) |
| `store/migrations/0038_skill_model_invocation.sql` | Fase 15.9-a: kolom `agent_skills.disable_model_invocation` (skill tidak ditawarkan ke model) |
| `store/migrations/0037_tool_hooks.sql` | Fase 15.5-h: `tool_hooks` (hook pre/post tool: event, pola tool, argv, batas waktu, menyala, hash skrip saat disetujui, `approved_at`) |
| `store/migrations/0020_checkpoints.sql` | Fase 15.1-d: `checkpoints` (salinan berkas sebelum diubah agent: path, `existed`, `blob_hash`, ukuran, percakapan dan tugas asal; blob di `files/checkpoints/`) |
| `store/migrations/0019_mcp_oauth.sql` | Fase 12 (D10): kolom `mcp_servers.auth` (`none` atau `oauth`) |
| `store/migrations/0018_fork_origin.sql` | Fase 12 (D2): kolom `conversations.forked_from_id` dan `forked_from_title` (asal percakapan hasil fork) |
| `store/migrate.py` | Runner migrasi bernomor: `schema.sql` = versi 1, lalu `store/migrations/NNNN_nama.sql` (NNNN >= 0002), masing-masing sekali dalam satu transaksi; `PRAGMA user_version` dan tabel `schema_migrations` mencatat versi. Skema lebih baru dari kode ditolak |
| `store/db.py` | Satu koneksi bersama (RLock, `check_same_thread=False`, WAL, `foreign_keys=ON`), `transaction()` (`BEGIN IMMEDIATE`, bersarang bergabung), helper `rows/row/scalar/insert`, dekode kolom JSON/boolean otomatis |
| `store/rpc.py` | Pengganti RPC Postgres sebagai fungsi Python bertransaksi (lihat di bawah) |

Konvensi: id = uuid4 teks; timestamp = teks ISO-8601 UTC berformat tetap (`YYYY-MM-DDTHH:MM:SS.ffffff+00:00`) sehingga urutan leksikal = urutan waktu;
JSON = teks (kolom di `store.db.JSON_COLUMNS`); boolean = 0/1.

## Fungsi pengganti RPC (`store/rpc.py`)
`conversation_active_path`, `advance_active_leaf`, `set_active_branch`, `reset_stale_ai_status`,
`pending_tool_call_replace` / `claim` / `release` / `finalize`.
Semantiknya sama dengan versi Postgres (CAS daun aktif, lease + `attempt_id`/`fence`, receipt idempoten); kunci baris `FOR UPDATE` diganti
`BEGIN IMMEDIATE` (penulis serial).

## Perbedaan penting dari versi Postgres
- `messages.parent_id` memakai FK komposit tanpa `ON DELETE CASCADE` (cascade rekursif SQLite dibatasi 1000 tingkat); pesan hanya dihapus bersama percakapannya.
- `updated_at` dan `ai_status_at` dikelola trigger; perubahan yang hanya menyentuh `ai_status`/`unread` tidak menggeser `updated_at`.
- Menghapus percakapan menandai `chat_files` miliknya `deleted` dan mengosongkan `conversation_id`; blob di disk disapu oleh `store/maintenance.sweep_orphan_blobs` saat aplikasi mulai (blob tanpa baris `chat_files` berstatus `stored`, atau milik percakapan yang sudah dihapus, setelah masa tenggang 1 jam). Backup konsisten: `store/maintenance.backup_database(tujuan)` (`VACUUM INTO`, hanya DB); backup lengkap `store/bundle.create_bundle` = ZIP `works.db` + `files/` (pulih: `restore_bundle`). **Sebelum migrasi** yang tertunda pada DB berisi, `store/db.pre_migration_backup` menyimpan `backups/works-<waktu>-pre-migrate-v<N>.db` (tanpa rahasia; gagal = migrasi batal). DB yang `user_version`-nya lebih baru dari kode menimbulkan `store.migrate.SchemaTooNew`: backend tetap hidup dalam **mode terkunci** (`/health` = `{status:"blocked", code:"db_newer"}`, rute lain 503 `db_newer`) dan DB tidak disentuh. DB yang rusak (`database disk image is malformed`, T16-19) juga membuat backend tetap hidup dalam mode terkunci `db_corrupt`; `store/recovery.py` memulihkan dari backup `.db` sehat terbaru lewat `POST /api/recovery/restore` (berkas rusak dipindah menjadi `works.db.korup-<tanggal>`, tidak dihapus; rahasia yang terdekripsi master key diselamatkan dari byte berkas rusak dan dipasang ulang).
- `webapp_storage`, `visual_events`, dan `ai_response_feedback` (ditulis langsung oleh frontend lama) belum ada; ditambahkan di Fase 1b bila UI memerlukannya.
| `store/migrations/0052_work_mode.sql` | Fase 18.1: `conversations.work_mode` (`manual` bawaan, `plan`, `auto`); mode terakhir di `app_settings.last_work_mode` |
| `store/migrations/0053_job_mode.sql` | Fase 18.5: `scheduled_jobs.mode` (`manual` bawaan, `plan`, `auto`) |
| `store/migrations/0054_job_envelope.sql` | Fase 18.5b: `scheduled_jobs.envelope` (JSON), `envelope_hash`, `envelope_approved_at` |
| `store/migrations/0055_skill_requirements.sql` | Fase 19.3: `agent_skills.requirements` (JSON prasyarat skill: `bins`, `any_bins`, `env`, `os`, `tools`, `config`; NULL = skill lama, dibaca dari foldernya) |
| `store/migrations/0056_email_pairing.sql` | Fase 19.8: `pairing_codes.kind` boleh `email` (tabel dibangun ulang karena CHECK SQLite tidak bisa diubah); pengaturan Email lain memakai `app_settings` (`email_enabled`, `email_allowed_senders`, `email_conversations`, `email_history_id`) |
| `store/migrations/0059_subagent_profile_enabled.sql` | 20.3: `subagent_profiles.enabled` (sakelar per profil; bawaan 1, CHECK 0/1) |
| `store/migrations/0060_subagent_profile_proposals.sql` | 20.3 tahap C: `subagent_profile_proposals` (usulan profil dari model utama: `fields` JSON, `reason`, `similar_to`, status `pending`/`created`/`dismissed`) |
| `store/migrations/0061_messages_origin.sql` | 21.1 (AB-07-01): `messages.origin` (`owner` bawaan / `channel_untrusted` / `tool`). Pesan dari webhook, email, dan jadwal diberi `channel_untrusted`; habit review, simpan preferensi otomatis, tinjauan belajar, ekstraksi memori, `memory_save`, `about_me_update`, dan usulan skill hanya untuk `owner` |
| `store/migrations/0062_pending_action_results.sql` | 21.1 (AB-02-01): `pending_action_results` (hasil tindakan yang disetujui per `pending_id`; resume yang diulang memakai hasil ini, tidak menjalankan tindakan dua kali; baris lebih dari 2 hari dibuang saat menulis) |
| `store/migrations/0063_conversations_origin_channel.sql` | 14b.B1a (G1, Q4): `conversations.origin_channel` (`desktop` bawaan, `web-remote`, `telegram`, `whatsapp`, `email`, `scheduler`, `webhook`; sama dengan `channels.KNOWN_CHANNELS`) = kanal yang membuka percakapan, **bukan** `messages.origin`. Diisi saat percakapan dibuat dari kanal run yang berjalan (`run_context.current_origin_channel`). Percakapan lama diisi ulang dari kanal giliran pertama di `agent_tasks`, lalu dari peta `telegram_conversations` / `whatsapp_conversations` / `email_conversations` di `app_settings`; indeks `(origin_channel, updated_at)` |
| `store/migrations/0075_origin_channel_gateway_backfill.sql` | 14b-L L9.6a: perbaikan akar `origin_channel` salah `desktop` untuk percakapan baru dari gateway (persiapan chat membuat percakapan sebelum konteks run terisi; kini `run_context.run_in_channel`). Isi ulang baris yang masih `desktop` seperti 0063: kanal giliran pertama di `agent_tasks`, lalu peta `telegram_conversations` / `whatsapp_conversations` / `email_conversations`. Hanya `origin_channel`; tanpa hapus data |
| `store/migrations/0078_usage_call_style.sql` | 25.7 (asal 22.3-d): `usage_call_style` (1:1 dengan `usage_calls`, `ON DELETE CASCADE`): `response_length`, `coding_rules`, `high_risk_skipped`, `rules_applied`, `level_known`; baris lama di-backfill `level_known=0` dan tidak dihitung statistik |
| `store/migrations/0064_b3_data_baru.sql` | 14b.B3: (b) `side_chats` dibangun ulang tanpa UNIQUE per percakapan, dengan `title` (maks 120) dan `position`; pin lama = tab pertama (`position` 0); (c) `conversation_chapters(message_id PK, conversation_id, title 1-120, created_at)`, ikut terhapus bersama pesan; (e) `subagent_profiles.icon` (bawaan `bot`) dan `tint` (`blue`/`green`/`amber`/`violet`/`neutral`, bawaan `neutral`), profil bawaan Researcher = `search`/`blue`, Summarizer = `file-text`/`green`; (g) kolom `messages.input_tokens`, `output_tokens`, `cost_usd`, `fallback_from`, `duration_ms`, `final_status` (`done`/`stopped`/`failed`/`timeout`), `error_code` (NULL = tidak dilaporkan / pesan lama) |
| `store/migrations/0065_messages_tool_activity.sql` | 14b.B4a: `messages.tool_activity` (JSON, nullable) = daftar frame `tool_activity` terakhir per panggilan tool pada satu giliran asisten; `GET .../active-path` memuatnya |
| `store/migrations/0066_learning_proposals_message.sql` | 14b.B4f: `learning_proposals.message_id` (pesan asisten yang memicu usulan/hasil belajar; NULL = lama atau dari tinjauan kebiasaan) + indeks parsial. Memori hasil ekstraksi per giliran ikut dicatat sebagai baris `approved` (`trigger_kind` `extraction`, `result.memory_id`). `GET .../active-path` memuat `learned` per pesan asisten |
| `store/migrations/0067_subagent_run_events.sql` | 14b.B4b: `subagent_run_events(id, run_id, payload JSON, created_at)` = frame `tool_activity` per langkah run subagen (maks 400 per run), ikut terhapus bersama run |
| `store/migrations/0068_messages_reasoning.sql` | 14b.B4c: `messages.reasoning` (TEXT, nullable) = ringkasan pikiran model dari provider yang mendukung (Gemini 2.5/3 lewat `thinking_config.include_thoughts`; `WORKS_REASONING=0` mematikan) |
| `store/migrations/0069_drop_response_feedback.sql` | 14b.10a-4: menghapus `ai_response_feedback` (like/dislike dihapus dari produk); data umpan balik lama ikut hilang |
| `store/migrations/0073_pending_action_starts.sql` | 14b 11.2zc: `pending_action_starts` (penanda write-ahead per `pending_id`, ditulis SEBELUM tool izin dijalankan; penanda tanpa baris di `pending_action_results` = hasil tidak pasti, Retry menyelesaikan kartu dengan `execution_uncertain` tanpa eksekusi ulang dan tanpa model; baris lebih dari 2 hari dibuang saat menulis). Catatan: 0070-0072 belum tercatat di tabel ini |
| `store/migrations/0079_usage_call_price_source.sql` | 25.4 (skema disetujui 25.3, ADR §9.4 D-5): tambah kolom `price_source TEXT NOT NULL DEFAULT 'none' CHECK (price_source IN ('manual', 'models_dev', 'openrouter', 'none'))` pada `usage_calls` tanpa indeks; backfill `'manual'` untuk baris `engine = 'works' AND cost_usd IS NOT NULL`, sisanya `'none'`. Pilihan sumber harga per model disimpan di `app_settings` (`catalog_price_source:<provider_id>:<model_id>`) tanpa migrasi tambahan. Catatan: 0074-0078 ditambahkan di fase masing-masing |
| `store/migrations/0080_approval_rule_folder.sql` | 26.2: tambah `approval_rules.folder TEXT NOT NULL DEFAULT ''`. Aturan lama (`''`) tetap berlaku di mana saja; nilai terisi membatasi aturan izinkan pada folder itu |
| `store/migrations/0082_push_subscriptions.sql` | 32.2: tabel `push_subscriptions` (satu langganan Web Push per `remote_devices.id`, `endpoint` unik); dihapus saat perangkat dicabut. Rollback: `DROP TABLE push_subscriptions` |
| `store/migrations/0083_pending_tool_calls_side_chat.sql` | Fase 34.1 (D-1, D-8, D-9): bangun ulang `pending_tool_calls` (lepas UNIQUE `conversation_id`, tambah `side_chat_id` FK `ON DELETE CASCADE`, tambah indeks unik parsial `pending_tool_calls_main_uniq` & `pending_tool_calls_side_uniq`) dan `pending_tool_call_receipts` (`message_id` nullable + `side_chat_id` dengan CHECK saling eksklusif); tambah `checkpoints.side_chat_id` & `checkpoints.label` (tanpa FK cascade agar checkpoint tetap ada untuk rollback saat tab dihapus) |
| `store/migrations/0084_side_proposals.sql` | Fase 34.2 (D-2, D-6, D-7, D-12): kolom `messages.side_card` (JSON, kartu "From side chat"; baris `messages` role `user`), tabel `side_proposals` (usulan `send_to_main`/tombol manual: `status` `proposed`/`queued`/`sent`/`declined`, `title` 1-120, `content` 1-8000, `files` JSON relatif maks 50 + `files_more`, `source_kind` untuk penanda tidak tepercaya, FK `side_chat_id` & `conversation_id` `ON DELETE CASCADE`, indeks antrean FIFO) dan `side_action_decisions` (kunci `side_chat_id`+`message_id`+`op_id`, sekali-pakai, FK `side_chat_id` cascade). Kartu yang sudah `sent` adalah baris `messages` biasa sehingga tetap ada saat tab dihapus. |
| `store/migrations/0086_bots_teams.sql` | Fase 35.1 (ADR §18.4, O-35-2, O-35-5; slot `0085` dicadangkan untuk 31b paralel): 6 tabel baru (`bot_teams` + trigger proteksi tim bawaan, `bot_team_docs`, `bots` dengan `inherit_global=0` terkunci, `CHECK` poster animasi, indeks unik parsial `bots_one_boss_per_team_uniq`, dan `stale_after_hours`, `bot_docs`, `bot_doc_revisions`, `bot_proposals`); tambah kolom `team_id`/`bot_id` + indeks ke `conversations` (tanpa menggeser `updated_at`), `scheduled_jobs`, `webhooks`, `workflows`, `workflow_runs`, `usage_calls`, `notifications`; seed atomik Tim `umum` (`General`), catatan kosong, dan `Boss General` (`boss-umum`). Berkas avatar disimpan di `<WORKS_DATA_DIR>/bot-avatars/`, bukan BLOB SQLite. |
