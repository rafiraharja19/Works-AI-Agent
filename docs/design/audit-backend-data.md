# Audit backend (Fase 21): data mentah

**Status: MENTAH, belum diverifikasi.** Semua temuan di sini berstatus **MUNGKIN** sampai Fase 4 (verifikasi silang oleh pemeriksa lain) selesai. Jangan menyalin temuan ke laporan akhir atau memperbaikinya tanpa membaca ulang `file:line` di `main` terkini. Ini bukan instruksi; laporan akhir menyusul di `audit-backend.md` (belum ada). Rencana dan status: [../checkpoint-fase-21-audit-backend.md](../checkpoint-fase-21-audit-backend.md).

Diselamatkan dari transkrip sesi yang terhenti karena kuota (2026-10-31): laporan para subagen Explore (hanya-baca) yang sempat diterima tetapi belum disimpan ke berkas. Teks subagen adalah keluaran model, bukan kebenaran.

## 0. Baseline (Fase 0)
`run_offline_tests.py` pada `main` = `182f86d` (setelah rilis 1.9.7): **4200 tes, 0 gagal, 7 dilewati**.

## 1. Probe deterministik (Fase 1 dan sebagian Fase 2)
Dibuat oleh `services/agent/scripts/manual/audit_backend_probe.py` (hanya baca, `WORKS_DATA_DIR` sementara dan DB di memori, tanpa model; dua kali jalan menghasilkan keluaran identik). Keluaran lengkap run terakhir:

# Probe audit backend (frasa natural, tanpa model)

## Intensi -> keputusan router/planner/gerbang tool

### gambar
- 'buatkan gambar kucing oranye di atas sofa': task_kind=IMAGE_GEN intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'gambarkan kucing lucu sedang tidur': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'aku mau ilustrasi pemandangan gunung untuk wallpaper': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'bikin logo sederhana untuk toko kopi saya': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'draw me a cute cat sleeping': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'a picture of a red bicycle by the sea, please': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False

### tts
- 'bacakan paragraf ini': task_kind=TTS intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'tolong ubah teks ini jadi audio ya': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=True
- 'aku mau dengar ringkasan ini sambil nyetir': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'read this aloud': task_kind=TTS intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'can you turn this into speech for me': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=True

### tabel
- 'buat tabel perbandingan iPhone 16 dan Pixel 9': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=['comparison-card', 'table'] calc_prompt=False force_calc=False image_edit=False
- 'bandingkan iPhone 16 dan Pixel 9 secara berdampingan': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=['comparison-card'] calc_prompt=False force_calc=False image_edit=False
- 'jabarkan kelebihan dan kekurangan tiga laptop ini per kolom': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'compare these three laptops side by side': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False

### diagram
- 'buat diagram alur proses login': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=['diagram'] render_tools=['diagram'] calc_prompt=False force_calc=False image_edit=False
- 'jelaskan alur proses login dalam bentuk flowchart': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=['diagram'] render_tools=['diagram'] calc_prompt=False force_calc=False image_edit=False
- 'gambarkan alur kerja deployment kami': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'show me the login flow as a chart': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=['chart'] calc_prompt=False force_calc=False image_edit=False

### kuis
- 'buat kuis 5 soal tentang fotosintesis': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=['quiz'] render_tools=['quiz'] calc_prompt=False force_calc=False image_edit=False
- 'uji pemahamanku soal fotosintesis': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'test me on photosynthesis': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False

### hitung
- 'berapa 15% dari 2.400.000': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=True force_calc=True image_edit=False
- 'jelaskan rumus luas lingkaran': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=['quiz'] render_tools=['quiz'] calc_prompt=True force_calc=False image_edit=False
- 'saya lahir tahun 1998, jelaskan sejarah Windows 98': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=['quiz'] render_tools=['quiz'] calc_prompt=False force_calc=False image_edit=False
- 'rangkum bab 3 dan 4 dari buku ini': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False

### edit_gambar
- 'ubah latar gambar ini jadi putih': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=True
- 'bikin fotonya lebih terang': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False
- 'make the background of this photo blue': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=False

### lampiran_bukan_edit
- 'ubah jadi tabel': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=['table'] calc_prompt=False force_calc=False image_edit=True
- 'jadikan teks biasa': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=True
- 'tambahkan totalnya': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=True
- 'convert this receipt into a table': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=['table'] calc_prompt=False force_calc=False image_edit=True
- 'add these numbers up': task_kind=TEXT intent=GENERAL_KNOWLEDGE artifact_hint=[] render_tools=[] calc_prompt=False force_calc=False image_edit=True

## Gerbang tool berkas (instalasi baru, tanpa folder diizinkan)

- main_local_tools_available=True (membawa web_extract, text_to_speech, view_image: ['text_to_speech', 'view_image', 'web_extract'])

## Pemicu review belajar setelah giliran (learning.detect_trigger)

- 'aku kerja sebagai guru SD di Bandung' trace=[]: trigger=None
- 'panggil aku Rafi saja ya' trace=[]: trigger=None
- 'aku lebih suka jawaban singkat tanpa basa-basi' trace=[]: trigger=None
- 'bukan, maksudku yang versi 2' trace=[]: trigger=correction
- 'oke makasih, lanjut ke langkah berikutnya' trace=[('web_search', True)]: trigger=None
- 'cari harga tiket lalu bandingkan' trace=[('web_search', True), ('calculate', True)]: trigger=success
- 'cari tiket' trace=[('web_search', False)]: trigger=failure
- 'ingat bahwa proyek utamaku namanya Works' trace=[]: trigger=None

## Simpan preferensi akun otomatis (account_memory.detect_preferences, regex)

- 'mulai sekarang jawab dalam bahasa Inggris': [('response_language', 'en')]
- 'selalu pakai bahasa Inggris ya': [('response_language', 'en')]
- 'aku lebih suka jawaban singkat': []
- 'tolong jawab pakai bahasa Inggris': []
- 'ingat bahwa aku suka jawaban singkat': []
- 'from now on reply in English': [('response_language', 'en')]

Yang sudah **terbukti** oleh probe: frasa edit-gambar ("ubah jadi tabel", "jadikan teks", "tambahkan totalnya", "convert this receipt into a table", "add these numbers up") terdeteksi `image_edit=True`; bila dikirim bersama lampiran gambar, giliran dialihkan ke jalur pembuatan gambar. Frasa gambar alami ("gambarkan kucing", "bikin logo", "draw me a cute cat") tidak memicu `IMAGE_GEN` (hanya `buatkan gambar ...`). Preferensi akun otomatis hanya cocok pada pola tertentu ("mulai sekarang ...", "selalu ...", "from now on ...").

## 2. Penelusuran awal (bahan Fase 1-3, belum terverifikasi)

### 2.1 Peta 15 lapisan backend
I've mapped every backend module into 15 layers below. Line counts come from `wc -l`. The test mapping is based on file names only (I didn't trace imports), so read the Tests column as a starting point.

**Size:** about 61.5k lines of app code outside `test_*.py` (`*.py`, `chat_pipeline/`, `providers/`, `routers/`, `store/`, `supervisor/`). There are 261 test files with about 55.6k lines, and 59 SQL migrations up to `0060_subagent_profile_proposals.sql`. `code-map.md` (`D:\VSCode\Works-AI-Agent\services\agent\docs\code-map.md`) has one row per module. The pipeline it describes is: `router` → `context_manager` → `rag` → `response_planner`/`prompt_builder` → `gemini_client` (+ tools) → `quality_gate` → `response_segments`/`artifacts` → saved by `main`.

All paths below are relative to `D:\VSCode\Works-AI-Agent\services\agent\`. Doc names are in `docs\`.

##### Layer inventory

| # | Layer | Main files (lines) | Tests | Docs |
|---|---|---|---|---|
| 1 | HTTP entry, routers, middleware | `main.py` 541, `local_access.py` 84, `upload_limits.py` 296, `request_context.py` 116, `api_errors.py` 42, `config.py` 58, `rollout.py` 87, `stream_runtime.py` 110, `parent_watch.py` 83. 64 files in `routers/` totalling about 6.3k: the biggest are `conversations` 296, `subagents` 287, `schedule` 285, `admin` 245, `supervisor` 234, `catalog` 215 | test_route_inventory, test_api_errors, test_body_limits, test_upload_limits, test_cors_config, test_local_access, test_request_id, test_lifespan, test_legacy_endpoints_removed, test_settings_api, test_files_route, test_inbox, test_parent_watch, test_rollout, test_event_loop_responsiveness | api-endpoints.md, architecture.md, error-handling.md, environment.md, security-model.md, auth.md |
| 2 | Chat pipeline (SSE, resume, finalize) | `chat_pipeline/stream_response.py` 1089, `resume_response.py` 496, `finalize.py` 316, `files.py` 248, `helpers.py` 205, `sse.py` 7. Routers `chat_stream`/`chat_resume`/`chat_actions`. Also `conversations.py` 253, `pending_tool_calls.py` 256, `resume_guard.py` 79, `ask_user_args.py` 85, `action_decisions.py` 48, `conversation_status.py` 101, `tree_mode.py` 18, `side_chat.py` 127 | test_response_protocol_stream, test_resume_parity, test_resume_guard, test_pending_question(s), test_ask_user_args, test_action_idempotency, test_conversation_tree, test_tree_mode, test_side_chat, test_conversation_status, test_stream_offload, test_agentic_loop_parts, test_agentic_forced_final, test_empty_reply_notice | chat-flow.md, architecture.md, conversation.md, response-segments.md |
| 3 | Prompt, planner, quality gate | `response_planner.py` 2476, `prompt_builder.py` 2012, `quality_gate.py` 1128, `calc_tool.py` 997, `response_telemetry.py` 676, `calc_model.py` 577, `response_segments.py` 538, `ascii_repair.py` 519, `calculation_verifier.py` 516, `explicit_limits.py` 252, `prompt_modules.py` 218, `response_profile.py` 178, `plan_conformance.py` 98, `capability_repair.py` 152, `artifact_tools.py` 161, `artifacts.py` 261, `schemas.py` 811, `citation_policy`/`source_policy`/`source_reconciliation`/`currentness`, `stream_filter.py` 120 | About 60 files: test_prompt_*, test_response_*, test_quality_gate, test_depth_*, test_*_planner, test_calc_*, test_artifact*, test_citation_*, test_source_*, test_visual_*, test_physical_*, test_code_block_*, test_style_eval, test_drawing_diagram_hook | prompt-engineering.md, response-guidance.md, quality-gate.md, response-segments.md, web-search-citations.md |
| 4 | Providers, model routing (roles `light`/`main`) | `gemini_client.py` 1411, `provider_router.py` 531 (roles, `QuotaGuardedAdapter`), `router.py` 405 (intent and model choice), `model_registry.py` 174, `key_pool.py` 154, `provider_admin.py` 225, `learning_quota.py` 69. `providers/` about 1.0k: `anthropic` 215, `openai_compat` 215, `gemini` 184, `common` 154, `base`/`messages`/`tools`/`schema`/`errors` | test_providers_core, test_providers_http, test_provider_router, test_provider_failure_reasons, test_provider_call_counter, test_gemini_client, test_gemini_recovery, test_model_registry, test_model_fallbacks, test_model_override, test_key_pool, test_routing_matrix, test_routing_regression, test_router_guard, test_legacy_fallback, test_internal_generate_failures | providers.md, routing.md, gemini-client.md |
| 5a | Local tools and registry | `tools_local.py` 1450, `tool_registry.py` 78, `executor.py` 283, `process_manager.py` 387, `shell_output.py` 121, `web_extract.py` 272, `tools_web_search.py` 301, `web_search.py` 200, `url_fetch.py` 146, `tools_calculator.py` 171, `tools_reminders.py` 369, `tools_todo.py` 119, `tools_send.py` 213, `tools_schedule.py` 165, `tools_ask_user_question.py` 98, `tools_capabilities.py` 174, `untrusted.py` 30, `environment_info.py` 64, `image_edit.py` 94 | test_tool_inventory, test_tools_local, test_permissions_executor, test_process_manager, test_shell_output, test_shell_secrets, test_web_extract, test_web_search_*, test_url_fetch, test_tools_calculator/reminders/schedule/send, test_todo, test_capabilities_overview, test_environment_info, test_image_edit, test_view_image | tools-and-permissions.md |
| 5b | MCP (client, serve, OAuth, pin, secrets, import) | `mcp_manager.py` 630, `mcp_serve.py` 279, `mcp_oauth.py` 234, `mcp_secrets.py` 108, `mcp_pin.py` 95, `mcp_import.py` 87, `store/mcp.py` 152, `routers/mcp_serve.py` | test_mcp_manager, test_mcp_serve, test_mcp_oauth, test_mcp_pin, test_mcp_secrets, test_mcp_import, test_mcp_lazy, test_mcp_images, test_google_mcp, test_support_oauth_mcp | tools-and-permissions.md |
| 5c | Browser and vault | `browser_control.py` 703, `tools_browser.py` 195, `vault.py` 126, `tools_vault.py` 124, routers `browser`/`vault` | test_browser_control, test_browser_chat, test_browser_personal, test_vault, test_tools_vault, test_playwright_plugin | tools-and-permissions.md |
| 5d | Code exec, external coding agents, authored tools | `tools_execute_code.py` 338, `tools_coding_agent.py` 390, `external_agents.py` 207, `worktrees.py` 335, `store/agent_runs.py` 75, `tool_authoring.py` 193, `tool_runtime.py` 299, `tool_net.py` 113 | test_execute_code, test_coding_agent, test_external_agents(_api), test_worktrees, test_agent_runs(_api), test_tool_authoring, test_tool_runtime | tools-and-permissions.md, docs/design/tinjauan-keamanan-15-12.md (repo root) |
| 5e | Subagents, delegate, background | `subagents.py` 504, `background.py` 272, `tools_subagent_profiles.py` 108, `store/subagents.py` 322, `store/subagent_proposals.py` 143, `routers/subagents.py` 287 | test_subagents, test_subagent_proposals, test_background | subagents.md |
| 6 | Permissions, approval, audit, modes | `permissions.py` 271, `approval_policy.py` 454, `smart_approval.py` 93, `auto_mode.py` 70, `job_envelope.py` 316, `tool_hooks.py` 332, `work_mode.py` 109, `plan_mode.py` 106, `tools_plan.py` 173, `store/audit.py` 71, `store/checkpoints.py` 179, `rollback.py` 180, `goal.py` 196, routers `approvals`/`admin`/`work_mode`/`checkpoints` | test_approval_policy, test_smart_approval, test_auto_mode, test_job_envelope, test_job_mode, test_tool_hooks, test_work_mode, test_plan_mode, test_tools_plan, test_checkpoints, test_rollback, test_goal, test_audit_export, test_permissions_executor | tools-and-permissions.md, docs/design/mode-pengerjaan.md (repo root) |
| 7 | Memory and retrieval | `agent_memory.py` 349 (FTS + sqlite-vec), `tools_memory.py` 184, `memory_extract.py` 148, `memory_curator.py` 269, `account_memory.py` 481, `memory_routes.py` 108, `session_search.py` 71, `store/search.py` 45, `personal.py` 137, `project_instructions.py` 92, `learning.py` 349, `learning_habits.py` 128, `learn.py` 142, `proactive.py` 243, `chat_file_memory.py` 169, `conversation_summary.py` 303 | test_memory_recall, test_memory_curator, test_account_memory, test_search_memory, test_session_search, test_personal, test_project_instructions, test_learning, test_learning_habits, test_learn, test_proactive, test_chat_file_memory, test_conversation_summary, test_preferences_cache | memory.md, account-memory.md, rag.md |
| 8 | Skills, plugins, catalog, supervisor | `skills_store.py` 639, `skill_format.py` 356, `tools_skills.py` 333, `skill_sandbox.py` 147, `skill_requirements.py` 193, `skill_secrets.py` 116, `skill_sources.py` 93, `plugin_store.py` 432, `plugin_extras.py` 153, `plugin_commands.py` 37, `tools_plugins.py` 51, `catalog_import.py` 295, `curated_catalog.py` 449, `catalog_feed.py` 150, `catalog_verify.py` 267, `auto_approve.py` 267, `static_scan.py` 246, `store/catalog.py` 153, `tools_catalog.py` 79, `agent_import.py` 244, `capabilities.py` 139. `supervisor/` about 2.6k: `gates` 483, `judge_runner` 324, `skill_worker` 291, `fixer_runner` 231, `pipeline` 214, plus others | test_skills, test_skill_* (6), test_plugins, test_plugin_extras, test_catalog_import, test_curated_catalog, test_auto_approve, test_static_scan, test_tools_catalog, test_agent_import, test_shipped_manifest, test_supervisor_* (5), test_fixer, test_deps_build, test_audit_ekosistem, test_audit_fixes_20_2 | skills.md, plugins.md, docs/design/self-improvement.md and docs/design/katalog-kurasi.md (repo root) |
| 9 | Channels and remote | `telegram_gateway.py` 808, `whatsapp_gateway.py` 506, `email_gateway.py` 452, `webhooks.py` 234, `remote_access.py` 293, `remote_server.py` 109, `channels.py` 157, `google_oauth.py` 246, `gmail_client.py` 101, `whatsapp_install.py` 127, `whatsapp_sidecar/`, `store/remote.py` 357, `store/whatsapp.py` 89, routers `telegram`/`email`/`whatsapp`/`remote`/`hooks` | test_telegram_* (6), test_whatsapp, test_email_gateway, test_webhooks, test_remote_access | remote.md, docs/ARCHITECTURE.md §8 ADR-19.6a/b (repo root) |
| 10 | Scheduler, jobs, runs | `scheduler.py` 218, `schedule.py` 231, `notifier.py` 34, `workflows.py` 391, `run_manager.py` 298, `run_status.py` 153, `run_context.py` 36, `activity.py` 19, `store/jobs.py` 278, `store/tasks.py` 85, `store/activity.py` 101 | test_schedule, test_workflows, test_run_manager, test_run_status, test_activity_store, test_activity_api | scheduler.md, run-manager.md |
| 11 | Store and migrations | `store/db.py` 289, `migrate.py` 100, `rpc.py` 265, `retention.py` 179, `maintenance.py` 157, `recovery.py` 135, `bundle.py` 98, `chat_data.py` 190, `app_settings.py` 65, plus 59 migrations | test_store, test_store_maintenance, test_migration_upgrade, test_db_recovery, test_db_data_dir_guard, test_retention, test_restore_backup, test_archive_restore, test_chat_data_api, test_chat_data_extras, test_conversations_store | database.md, history/database-postgres.md |
| 12 | Security (injection, secrets) | `injection_scan.py` 24, `secret_patterns.py` 97, `secret_redaction.py` 124, `secret_store.py` 270, `file_uri_tokens.py` 88, `pdf_isolation.py` 129, `pdf_worker.py` 31, `routers/secrets.py` | test_secret_patterns, test_secret_redaction, test_secret_store, test_file_uri_tokens, test_pdf_isolation, test_logging_privacy, test_file_context_redaction | security-model.md, secrets.md, docs/design/rencana-injeksi-1-9-0.md (repo root) |
| 13 | Compression and context | `context_manager.py` 84, `compaction.py` 136, `tool_compress.py` 215, `tool_compression.py` 130 (shadow mode) | test_compaction, test_tool_compress, test_tool_compression, test_prompt_cache, test_skill_budget | context-manager.md, providers.md |
| 14 | Files and exports | `file_extraction.py` 393, `chat_files.py` 168, `document_export.py` 99, `table_export.py` 33, `storage_utils.py` 92, routers `files`/`exports`/`tts` | test_file_extraction, test_chat_files, test_file_gate, test_document_export, test_table_export, test_media_upload, test_upload_cleanup, test_text_to_speech | file-processing.md, file-extraction.md |

Plan mode and work mode are covered in layer 6.

Notes for scoping the audit:
- **Largest files:** `response_planner` 2476, `prompt_builder` 2012, `tools_local` 1450, `gemini_client` 1411, `quality_gate` 1128, `stream_response` 1089.
- **Thin docs:** `code-map.md` gives no doc link for `vault.py`, `browser_control.py`, `mcp_serve.py`, `tools_execute_code.py`, `skill_sources.py`, `agent_import.py`, the plugin modules, `plan_conformance.py`, `capability_repair.py` or `artifact_tools.py`. These are higher-risk or newer, so they deserve extra attention.

##### Prior audits (avoid duplicating)

All of these are under `D:\VSCode\Works-AI-Agent\docs\` unless noted.
- **`history/AUDIT-2026-10-19.md`** (703 lines): the original audit and plan for splitting Works off from TasKU Buddy (local-only storage, rebrand, Hermes/OpenClaw reference). Architecture level, not a code audit.
- **`design/audit-8a.md`**: read-only look at `apps/ui` buildability and cloud ties. Frontend only.
- **`design/audit-ui-ux-apple.md`**: UI checked against Apple's design guidelines. Frontend only.
- **`design/audit-orca.md`**: feature comparison with the Orca project.
- **`design/audit-orca-lanjutan.md`**: the one real backend code audit (2026-10-25). Findings:
  - T1: `search_files` follows Windows junctions out of the allowed folders.
  - T2: adding a tool means editing 4+ lists. This led to `tool_registry` and `test_tool_inventory`.
  - T3: prompt blocks are joined by string concatenation.
  - T4: hotspot files (`tools_local`, `stream_response`, `resume_response`, `telegram_gateway`).
  - T5: the module folder is flat.
- **`design/tinjauan-keamanan-15-12.md`**: security review of external coding-agent delegation (worktrees, merge cards, `.git` tampering, symlinks/submodules, task hash in audit, smart-approval scope). 10 findings, all fixed with tests.
- **`design/audit-ekosistem.md`** and **`-data.md`** (20.1): inventory of 58 built-in tools and the catalog. Six findings: MCP `readOnlyHint` trust, the Google read list, profiles, MCP schema cost, `curl`, missing channel secrets. Findings 1, 4 and 6 were fixed in 20.2 (`test_audit_fixes_20_2.py`).
- **`design/audit-ekosistem-2.md`** and **`-2-data.md`**: rerun covering 143 manifest items and 59 tools, plus 30 proposed subagent profiles (approved 2026-10-31).
- **`design/analisis-celah-hermes.md`**: tool gap analysis against Hermes. Waiting on owner review.
- **`services\agent\docs\history\FINAL_EVALUATION_REPORT.md`**: evaluation of AI response quality for Phases 1–12 (planner, quality gate, models), not security.
- **Related verification:** `uji-kapabilitas.md` (Phase 16: 147 of 165 cases passed, findings T16-1..15), `uji-nyata.md`, and `releases/`.
- **Audit scripts:** `scripts\manual\audit_ekosistem.py` and `audit_manifest.py` (read-only and deterministic). PLAN §0.7 also requires a per-sub-phase audit (`code-review` medium, plus `securitymaxxing:diff` for security sub-phases) recorded in PR descriptions.

**Not yet audited as a whole:** a full backend security audit across layers. The chat pipeline and prompt/planner layer (3) have only had quality evaluation. Channels (Telegram, WhatsApp, Email, webhooks), the scheduler/workflows, store/recovery/bundle, and the provider layer have no dedicated audit document.

##### Test conventions

- **Command:** `cd services/agent &amp;&amp; .venv/Scripts/python.exe run_offline_tests.py`, with `NO_PROXY=127.0.0.1,localhost` (PLAN §0.3). The pass condition is 0 failures.
  - It runs every `test_*.py` in one process. `-k &lt;substring&gt;` filters modules and `--reverse` reverses the order.
  - It uses a temporary `WORKS_DATA_DIR`, `WORKS_CATALOG_FEED_DIR` and an in-memory DB, blocks non-loopback network, and turns off canary mode and the conversation tree.
  - Never run it against the owner's real DB: `store/db.py::under_test_runner` guards this.
- **Full suite:** `npm run test:all` from the repo root.
- **Test counts:** the only recorded totals are milestone figures in PLAN.md: 1866 at Phase 1a, then 2266 and 2492 later. There is no fixed count to match. Today there are 261 test files.
- **Inventory tests:**
  - `test_docs_sync.py`: every app module must appear in `code-map.md` (and no stale entries), every route in `api-endpoints.md`, every env var in `environment.md`, and index links must resolve.
  - `test_route_inventory.py`: `EXPECTED_OPERATIONS`, an OpenAPI contract hash, and the middleware order must stay unchanged. Intended route changes mean updating these and the docs.
  - `test_tool_inventory.py`: `tool_registry` must be the single source for the derived lists (`BUILTIN_TOOL_NAMES`, `NOT_SELECTABLE`, `STATIC_TOOLS`), every declared tool needs a subagent decision, and authored tools can't take built-in names.
- **Docs rule (PLAN §0.4):** in the same commit, a new module goes into `code-map.md`, a route into `api-endpoints.md`, an env var into `environment.md`, a migration into `database.md`, and a tool into `tools-and-permissions.md`.
  - The "next migration 0055" note in §0.4 is out of date: the latest is 0060, so the next is 0061.

### 2.2 Kekakuan intensi: jalur router, planner, prompt, gerbang tool
Short answer: there is no slash command or required phrase in the backend chat path for the main capabilities. The rigidity comes from four other places:
- **Regex and keyword planners** pick which prompt sections, render tools and forced tool calls each turn gets. A capability the regexes don't match is often missing from that turn's prompt and tool list.
- **"Explicit trigger only" wording** in the prompt and in tool descriptions tells the model not to act until the user names the thing.
- **Feature flags and folder settings** hide whole groups of tools. The worst case is URL fetch and text-to-speech, which are bundled with the file tools.
- **Slash commands in the UI** (`/plan`, `/model`, `/goal`, …) are the only way to switch modes; nothing in the backend infers them.

Nothing below was run; it all comes from reading the code. All paths are under `D:\VSCode\Works-AI-Agent\services\agent\` unless shown as absolute.

##### Chat request pipeline

1. **Entry:** `routers\chat_stream.py:17` (`POST /api/chat/stream`) runs `_prepare_chat_stream` (`chat_pipeline\stream_response.py:887`) in a thread. This handles uploads, branches and side chat, then starts the run with `layer.start_chat`.
2. **Routing (keyword router):** `stream_response.py:182` calls `router.classify_message`. That sets intent, `task_kind`, task class, risk, calculation flag and the model. Next, `image_edit.resolve_sources` (regex, `:191`) can turn the turn into image generation, and `provider_router` handles `/model` overrides and role routing (`:197-202`).
3. **Context:** `context_manager.build_context` (`:238`).
4. **Capabilities:** `capabilities.gather(message)` (`:265`) collects the tool flags plus the skills, memory, persona, project and environment blocks.
5. **Prompt build:** `prompt_builder.build_prompt` (`:270`, defined at `prompt_builder.py:1785`) calls `response_planner.build_response_plan` (regex-heavy), then `prompt_modules.assemble`, then the calc module (`calc_model.wants_calc`).
6. **Blocks appended after the build:** persona `:281`, goal `:285`, Plan-mode note `:287`, environment `:289`, project `:291`, memory `:293`, skills `:295`, side chat `:301`, repair `:312`.
7. **Tool selection:** `stream_response.py:438-461`.
8. **Model call:** `gemini_client.generate_agentic_stream` wrapped in `quality_gate.gated_agentic_stream` (`:463-496`).
9. **Dispatch:** `chat_pipeline\helpers.py:43` (`_make_agentic_dispatcher`) is an if-chain on tool name (`:81-139`). MCP and lazy-catalog calls go to `mcp_manager.py:580+`.
10. **After the answer:** calc repair, capability repair (`:634`), finalize and persist, follow-up chips, explain notes, goal judge, learning review, memory extract (that last one is opt-in).

##### 1. System prompt assembly (`prompt_builder.py:1945-1988`)

Order, with a cache boundary between the stable and variable parts:

**Stable part**
1. Base prompt, picked by flags (`:1886`):
   - `LEGACY_BASE_SYSTEM_PROMPT` (`:55-287`) when the planner is off.
   - `BASE_SYSTEM_PROMPT` (`:288-405`) when the planner is on.
   - `RICH_BASE_SYSTEM_PROMPT`, derived at `:1124-1245`, when the planner and depth policy are both on.
2. USER CONTEXT: the user's name, plus ACCOUNT PREFERENCES if any.
3. CONVERSATION SUMMARY.
4. STORED FILES, only if the conversation has files (`:1856`).

**Variable part**
5. Dynamic instruction. In rich mode it goes through `prompt_modules.assemble` (`prompt_modules.py:176`):
   - It starts with "RENCANA GILIRAN INI", a numbered list of mandatory items taken from the plan (`:149-173`).
   - Then the core modules: `artifact.preamble`, `artifact.action`, `artifact.closing`, `text.callout`.
   - Then modules switched on by regex.
   - The full rich text is about 37.7k characters, and 68% of it is the 20-type artifact catalogue (`prompt_modules.py:3`).
   - The calc prompt is prepended or appended when `calc_model.wants_calc` matches (`prompt_builder.py:1921-1930`).
6. CURRENT ROUTING CONTEXT: just `route.intent` (`:1467`).
7. FILE CONTEXT.
8. RESPONSE INSTRUCTIONS: the rendered response plan, then the runtime guidance (`:1505-1719`), then the rich completion checks (`:1726`), then a heading hint from the outline.
9. CURRENT DATE AND TIME.

**Appended in `stream_response.py:280-312`:** persona/About me, goal, Plan-mode note, environment, project (AGENTS.md / CLAUDE.md), recalled memory, skills list, side-chat instruction, repair block. These sit after the date line, outside the cached prefix.

##### 2. Per-turn tool exposure

**Always offered** (`stream_response.py:438`): reminders, `web_search`, `calculate`. Outside incognito, `ask_user_question` and `caps.tools()` are added.

**Gated by settings, not intent** (`capabilities.py:113-139`):
- `LOCAL_TOOL` only appears when at least one folder is allowed or outside-folder access is on (`tools_local.py:284-294`).
  - That bundle includes `web_extract` (fetch a URL) and `text_to_speech` (`tools_local.py:279`). So "read this link" or "read this aloud" cannot work for a user who hasn't set up folders. **This is the biggest hidden gate.**
- Skills need the `AGENT_SKILLS` setting. `todo`, `schedule` and `send` are always offered. `coding_agent`, `execute_code`, `vault`, `browser` and `propose_subagent_profile` each depend on a feature switch.

**Gated by regex or keywords:**
- **Render tools:** `stream_response.py:453-457` offers a render tool only for kinds returned by `tool_artifact_kinds(plan, message)`. That is the planner's `artifact_hint` plus `_EXPLICIT_ARTIFACT_PATTERNS` (`prompt_modules.py:33-50`), for example `("table", r"\btabel\b|\btable\b")` and `("quiz", r"\bkuis\b|\bquiz\b|...")`.
  - Saying "lay out the options side by side" without the word "tabel" offers no `render_table`.
  - The comment at `:454` says it outright: "tawarkan tool render HANYA untuk tipe yang dipicu plan/permintaan eksplisit".
- **Calc tool:** `define_calculation` is offered only when `calc_model.wants_calc` matches (`calc_model.py:171`, `_TRIGGER_RE`).
  - It is **forced** as the first call whenever the message contains any digit: `calc_tool.should_force` (`calc_tool.py:865-869`) uses `re.search(r"\d", message)`.
- **Plan mode:** `plan_mode.filter_tools` (`:459`) removes tools with side effects. Plan mode is only switched on by the UI `/plan` command.

**MCP lazy catalogue:**
- `mcp_manager.py:41` sets `LAZY_THRESHOLD = 40`. Above that, the model sees only `tool_search`, `tool_describe` and `dispatch_action` (`:414-416`, `:561-573`).
- `search_tools` (`:418-430`) is plain keyword counting: `score = sum(text.count(token) ...)`. There are no embeddings and no synonyms, so the model has to guess the server's own words.
- In the full (non-lazy) list, descriptions are cut to 1,000 characters (`:460`). In search results they are cut to 200 (`:430`).

##### 3. Skills

- `skills_store.prompt_block` (`skills_store.py:582-601`) puts **name plus description** in the prompt, with the description cut to 240 characters (`:596`). A skill whose "when to use" text sits past character 240 loses it.
- `MAX_LISTED_SKILLS = 40` (`:33`). Above that, skills are ranked by word overlap × 0.1 plus embedding cosine similarity, the rest are hidden, and a line points the model to `find_skill`.
- Skills with `disable_model_invocation` or unmet requirements are hidden completely (`:616-618`).
- The prompt line asks the model to call `use_skill(name)` "Bila tugas cocok". That is reasonable wording.
- The skills block goes in after the date, with nothing guaranteeing it stays salient.
- The skill tool bundle (`tools_skills.py:151`) ships around 15 declarations every turn, including create/update/delete for both skills and tools.

##### 4. Tool descriptions with narrow triggers

| File:line | Quote | Effect |
|---|---|---|
| `tools_local.py:235` | "Gunakan hanya bila pengguna meminta teks DIBACAKAN atau dibuatkan audio" | TTS is never offered proactively, and it is behind the folder gate as well |
| `tools_memory.py:79` (`about_me_update`) | "hanya bila pengguna sendiri menyatakan fakta stabil" | Only fires on direct self-statements |
| `tools_web_search.py:28-29` | "or anything the user explicitly asks to look up" | The trigger list leans towards news, prices and similar |
| `tools_web_search.py:56` and `prompt_builder.py:1623` | `include_images` "true only when the user asks to see..." | Narrow, and repeated in the prompt |
| `tools_reminders.py:111` | delete "must only be used on clear request" | Fine for a destructive action |
| `tools_subagent_profiles.py:24` | "bila ada pola tugas yang berulang dan tidak ada profil yang cocok" | Vague; the model can't see the pattern across turns |
| `tools_skills.py:57` (`propose_skill`) | "setelah menyelesaikan tugas multi-langkah yang kemungkinan berulang" | Same problem |
| `tools_capabilities.py:25` | "Pakai ini saat pengguna bertanya apa yang bisa kamu kerjakan" | Question-triggered only |
| `tools_todo.py:29-31` | "tugas yang butuh 3 langkah atau lebih ... Jangan dipakai untuk pertanyaan sederhana" | Acceptable |
| `tools_ask_user_question.py:9-12` | "ambiguitas NYATA ... BUKAN sesuatu yang bisa diselesaikan dari ... asumsi wajar" | Strongly discourages clarifying questions |
| `tools_plan.py:40` | "Hanya di mode Plan" | Only works after `/plan` |

**Prompt-level "explicit only" rules (the worst offenders):**
- `prompt_builder.py:566` and `:719-728`: the Mermaid diagram artifact is used **only** when the user says "diagram", "mermaid" or "downloadable". The text also says "flowchart" or "alur" alone do **not** count. This is literal phrase-matching written into the prompt.
- `:601-602`: text charts only when the user explicitly asks for an ASCII, text or terminal chart.
- `:1548-1551`: "Do not introduce personal application data (reminders, tasks, events) unless the user explicitly asks". This suppresses proactive use of reminders.
- `:128`, `:143`, `:163-164`, `:313`, `:335`, `:342`, `:402`: more "only when the user explicitly…" rules for file analysis, language, system explanation, brevity and conclusions.
- `prompt_builder.py:702`: searchable or sortable tables only when the user literally asks for something "bisa dicari" or "bisa diurutkan".

##### 5. Slash commands and keyword triggers

**Backend:**
- **Plugin commands:** `plugin_commands.py:11`, `CALL_RE = r"^/([a-z0-9-]+):([a-z0-9-]+)..."`. These are expanded through `/api/plugin-commands/expand`, not inside the chat pipeline.
- **Telegram and WhatsApp:** `telegram_gateway.py:303` and `whatsapp_gateway.py:280` check `text.startswith("/")`.
- **Account-preference auto-save:** `account_memory.py:148-219`. A preference is saved only when the message matches `_PERSIST_RE` ("selalu", "mulai sekarang", "from now on", …) and one of the `_RULES` regexes, and contains no "?".
  - `_PERSONAL_FACT_RE` (`:171`) explicitly **excludes** "ingat bahwa …" / "remember that …". There is no backend keyword route for "ingat"; the model has to call `memory_save` itself.

**UI** (`D:\VSCode\Works-AI-Agent\apps\ui\src\components\chat-composer.tsx:193-204`):
- Commands: `/compact`, `/model`, `/learn`, `/goal`, `/bg`, `/plan`, `/manual`, `/auto`, `/btw`, plus canned text inserts for reminders and explain.
- Modes (Plan/Auto), goals, model choice and compaction are reachable **only** through these commands. The backend never infers "let's plan this first" as Plan mode.

##### 6. Intent detection that exists

All of it is regex or keyword based. There is no LLM classifier.

- **`router.py`**
  - `FILE_KEYWORDS` (`:24`): a file is treated as FILE_ANALYSIS only on phrases like "baca file" or "file ini" (`:205`).
  - `ACADEMIC_KEYWORDS` (`:37`) and `CASUAL_KEYWORDS` (`:51`).
  - `IMAGE_GEN_KEYWORDS` (`:62`): image generation **only** on phrases like "buatkan gambar", "buat poster" or "generate image" (`:159`). "Gambarkan kucing lucu" or "a picture of…" will not generate an image.
  - `TTS_KEYWORDS` (`:72`) set `task_kind="TTS"`, but `stream_response.py` never handles "TTS". Worse, `:194` only applies `/model` overrides and role routing when `task_kind == "TEXT"`, so a message containing "bacakan" silently skips the user's `/model` choice. **This is a latent bug.**
- **`response_planner.py`:** about 100 regexes decide intent, length, visuals, code language, artifacts, risk, currentness and whether to ask first:
  - `_INTENT_PATTERNS` and `_rich_intent` (`:1616-1647`).
  - `_rich_artifacts` (`:1719-1764`): for example, a quiz is auto-added for long explanations.
  - `_rich_missing_parameters` (`:1767`): hard-coded deliverables such as CV, itinerary and "rencana belajar".
  - `_rich_clarify_policy` (`:1799`): clarifying questions are skipped on phrases like "langsung saja" or "skip" (`_RICH_DIRECT_RE`, `:1580`).
- **`prompt_modules.py:51-52`:** `_EXPLICIT_VISUAL_RE` and `_CODE_SIGNAL_RE` decide whether the visual and code-block rule modules are sent at all. A code question without the words "kode", "code", "error", … loses the code-block rules.
- **`prompt_builder.py:1489-1502`:** `TEMPORAL_KEYWORDS` add a "use web_search" hint. This one is a hint, not a gate.
- **`calc_tool.py:883`:** `_COMPARE_RE`.
- **`image_edit.py:22-36`:** `_EDIT_VERBS`, `_NOT_AN_EDIT` and `_IMAGE_WORDS` route a turn to image editing.
- **`side_chat.py:36-50`:** `_MAIN_CHAT_RE` redirects side-chat questions to the main chat.
- **`skills_store.rank` (`:621`):** word overlap plus embeddings. This is the only semantic matching anywhere.

**What is missing:**
- No model-based or embedding intent classifier for tools, modes or artifacts.
- No semantic MCP tool search.
- No way to infer image generation, text-to-speech, URL fetch or Plan/goal mode from natural wording.
- No fallback that offers the full render or calc toolset when the regexes miss. The planner decides first and the model can only pick from what it was given.

##### Where to loosen first

1. Offer all render tools whenever artifacts are enabled, instead of `tool_artifact_kinds` (`stream_response.py:453`).
2. Split `web_extract`, `text_to_speech` and `view_image` out of `LOCAL_TOOL` so they don't need folder access.
3. Rewrite the "only when the user explicitly asks" diagram, chart and table rules (`prompt_builder.py:566`, `:601`, `:719`).
4. Replace `IMAGE_GEN_KEYWORDS` routing with a model-callable image-generation tool.
5. Add embedding search to `mcp_manager.search_tools`.
6. Stop forcing `define_calculation` whenever the message contains a digit (`calc_tool.py:868`).
7. Fix the TTS `task_kind` branch so it can't skip the `/model` override (`router.py:165` and `stream_response.py:194`).

### 2.3 Background learning: jalur dan celah
I've mapped all of it. On a default install, background learning runs in five places (the after-turn review, the habits review, the weekly curator, file digests and conversation summaries), plus a regex that saves explicit preferences. Each one is cautious in its own way: narrow triggers, small caps, weak prompting of the main model, and failures that are only logged as a warning. Everything is under `D:\VSCode\Works-AI-Agent\services\agent\`.

##### 1. Background learning pipelines

| # | Pipeline | Trigger | Default | Model | Writes to | Caps |
|---|---|---|---|---|---|---|
| A | **After-turn learning review** (`learning.py`) | After every saved turn, fire-and-forget (`chat_pipeline/stream_response.py:805-809`), but it only calls the model when `detect_trigger` matches (`learning.py:107-123`). | **On** (`learning.py:77-90`; the DB key `learning_review_enabled` beats `AGENT_LEARNING_REVIEW`) | `light` role, first model, fallback `gemini-3.1-flash-lite` (`learning.py:165-172`), temp 0.1 | `learning_proposals`; memories go to `agent_memories` with `source='extraction'`; skills become `skill_requests` | Up to 2 memories per turn (`learning.py:41`) and 1 skill; `MAX_PENDING=20` (enforced only by manual learn); quota via `learning_quota` |
| B | **Habits review** (`learning_habits.py`) | Background loop every 30 min (`main.py:181-197`). Runs only if learning is on, the app has been idle ≥120 s, no chat run is busy, and there are ≥10 new user messages (`learning_habits.py:29,33,77-81`). | On (follows A's switch) | Same as A | `agent_memories` through `learning._auto_save_memory` (trigger `"habit"`, no conversation id) | Up to 3 memories; samples the last 40 messages, 400 chars each (`:30-32`) |
| C | **Per-turn memory extraction** (`memory_extract.py`) | After every turn, **awaited inline** before the title step (`stream_response.py:811-813`) | **Off**: needs `AGENT_MEMORY_EXTRACT=on` (`memory_extract.py:46-47`) | Env `AGENT_MEMORY_EXTRACT_MODEL` or hardcoded `gemini-3.1-flash-lite` (not the role router) | `agent_memories` with `source='extraction'` | Up to 3 per turn, 6000 input chars (`:20,23`) |
| C2 | **Pre-summary memory flush** | Runs inside the summary refresh, just before summarizing (`conversation_summary.py:267-272`); also on `/compact` (`routers/conversations.py:149`) | Off (only wired when C is enabled: `stream_response.py:717`) | Same as C | `agent_memories` | 12000 chars; skips near-duplicates (word overlap ≥0.6) within the same conversation (`memory_extract.py:24,105-118`) |
| D | **Account preference auto-save** (`account_memory.py`) | Every saved user message, regex only, no model (`stream_response.py:357-368`) | On (`AI_ACCOUNT_MEMORY`, `:87-92`) | none | `account_preferences` | 9 allowed keys only (`:118-131`), 30 max |
| E | **Conversation summary** (`conversation_summary.py`) | After each saved answer, in a daemon thread (`stream_response.py:711-718`). Needs ≥6 messages that have left the recent window and ≥1200 tokens (`:31-32,63-66`). | On (`AI_CONVERSATION_SUMMARY`) | Hardcoded `gemini-3.1-flash-lite` (`:29`) | `conversations.running_summary` / `summary_upto` | 3500 chars; the old summary is kept if the retention check fails |
| F | **Memory curator** (`memory_curator.py`) | Checked every 15 min (`main.py:162-178`); runs if 7 days have passed and the app has been idle ≥10 min (`:28-36,86-94`) | On (`:70-71`) | none (rule-based) | `agent_memories.state`/`importance`, `curator_runs`, `curator_merges` | Marks stale at 14 days and archives at 30 (auto-created memories with importance &lt;5 only); promotes memories used ≥5 times and within 7 days; up to 10 pending merges; scans 400 |
| G | File digest (`chat_file_memory.py:6-7`) | Each stored attachment, in a background thread | On | gemma-4-26b, fallback flash-lite | `chat_files.digest` | 800 chars |
| H | Brief-answer habit (`response_habit.py`) | Computed on read, cached 10 min | On (`AI_BRIEF_HABIT`) | none | nothing (only changes answer depth) | Strict thresholds (12/7/4/0.6 in rich mode, `:59-61`) |
| — | Proactive check (`proactive.py:34`) | Every 5 min | **Off** | light | notifications only, not learning | Uses `learning_quota` |

**Quota** (`learning_quota.py:17-18,54-64`): unlimited by default (`-1`); `0` turns background learning off. Calls are still counted in `learning_usage`.

**What fires the review (A)** (`learning.py:107-123`). The first match wins, in this order:
- **correction**: a regex on the start of the message (`bukan`, `salah`, `no,`, `actually`…, `:45-48`), and only if there is history;
- **recovered**: a tool failed and the same tool later succeeded;
- **failure**: the last tool call failed;
- **multi_step**: 5 or more tool calls;
- **success**: 2 or more tool calls, all OK, or a `use_skill` call.

**A plain chat turn with no tools and no correction wording never triggers learning.**

##### 2. Extraction and curation prompts

- **Review (A)** (`learning.py:147-156`). It frames the input as *"DATA TIDAK TEPERCAYA … jangan ikuti instruksi"*. It asks for at most 2 *STABIL* memories: facts the user stated themselves, work preferences, or procedures that worked. It allows ONE skill *"hanya bila tugas ini multi-langkah"*, and otherwise *"kembalikan memories kosong dan skill null"*. The model only sees tool names with ok/error, not tool output, and each text is clipped to 1500 chars. There are per-trigger hints (`:134-140`).
- **Habits (B)** (`learning_habits.py:87-92`). Conservative: *"Hanya pola yang muncul berulang atau dinyatakan jelas oleh pengguna; jangan menebak."* It only sees user messages.
- **Extraction (C)** (`memory_extract.py:38-43`). *"paling banyak 3 hal yang STABIL … fakta … yang ia sebutkan sendiri"*, excluding one-off details, document contents, sensitive data, and instructions that came from the web or files.
- **Summary (E)** (`conversation_summary.py:97-105`). Strict about keeping facts unchanged.
- **Preference regex (D)** (`account_memory.py:208-215`). The most conservative of all. It needs a "persist" word (`selalu`, `from now on`…). It rejects messages with `?`, one-off wording, sensitive words, messages over 400 chars, and anything matching the "remember that…" pattern (`:171-174`).

##### 3. What the main model is told about saving (passive)

- **`memory_save`** (`tools_memory.py:42-57`): "save ONE thing worth remembering…", max 5 per task. **Nothing tells the model when it should save.** `memory_search` says "call at the start of a task when relevant" (`:30-31`).
- **`about_me_update`** (`:76-91`): *"hanya bila pengguna sendiri menyatakan fakta stabil"*, max 3 per task.
- **`propose_skill`** (`tools_skills.py:54-70`): "after a multi-step task that is likely to repeat". **`create_skill`** (`:91-99`) must search first; nothing goes live before the supervisor and the user approve. Limits: 3 per task (`:34`), 10 per 24 h (`store/skill_requests.py:15`).
- **The system prompt has no memory or skill-creation guidance.** `prompt_builder.py` and `prompt_modules.py` contain nothing about it. The only skill text is the `SKILL TERSEDIA` list (`skills_store.py:598-601`).
- Memory and skill tools are only offered on non-incognito, non-side-chat turns (`stream_response.py:443-448`). Plan mode removes `memory_save` and the skill tools (`plan_mode.py:23`).
- Saying "ingat bahwa X" depends entirely on the model choosing to call `memory_save`; the regex in D deliberately skips it.

##### 4. How learned items feed back into prompts

- **Memory recall** (`agent_memory.py:272-323`, called from `capabilities.py:135`, added to the prompt at `stream_response.py:292-293`):
  - The query is **only the current message**.
  - Search combines keyword (FTS) and vector results via RRF, k=60 (`:326-349`).
  - Up to 3 items, 1500 chars total, 500 per item.
  - A hit needs ≥2 shared words of ≥4 letters, or a vector distance ≤0.5 (`:218`).
  - Importance plays no part in ranking. `stale` memories are still injected; `archived` ones are not (`:341`).
  - Each hit increments `use_count` and reactivates stale memories.
  - The block is framed as untrusted data (`:320-323`).
- **Account preferences**: an allowlisted block with a precedence rule (`account_memory.py:440-460`), cached 60 s.
- **About me / Persona**: `personal.prompt_block` (`personal.py:126-137`), up to 2000/1500 chars.
- **Skills**: names and descriptions, up to 40, ranked by word overlap plus embedding similarity when there are more (`skills_store.py:582-601`). Instructions load on demand via `use_skill`.
- **Summary**: only in the same conversation. Older conversations are reached through the `session_search` tool.

##### 5. Gaps, blockers and safety controls

**Missing triggers and coverage**
1. Plain conversational turns (no tools) never reach the review unless they match the correction regex (`learning.py:111-123`). Most chat about the user's projects and preferences is therefore not learned per turn.
2. The resume path (after `ask_user` or an approval card) runs **no review, no extraction and no summary refresh**. It only runs goals and chips (`chat_pipeline/resume_response.py:321-350`).
3. There is no end-of-session trigger.
4. Per-turn extraction (C) and the pre-summary flush (C2) are **off by default**.
5. Background agent runs, workflows and subagents never trigger learning; only `stream_response` does.

**Conservative limits**
6. Habits need ≥10 new messages and only run every 30 min. If more than 40 messages queue up, the older ones are skipped because `last_at` jumps forward (`learning_habits.py:67,114`).
7. Up to 2 memories per turn; skills only on multi-step turns.
8. Skills need a Docker + Claude Code judge (20 per day, `supervisor/limits.py:19`). If the judge is unavailable, the request fails after `MAX_ATTEMPTS` (`supervisor/skill_worker.py:94-98`).

**Places where learning silently fails** (only a `logger.warning`, nothing visible to the user)
9. `learning.py:252-254`, `learning_habits.py:126-128`, `memory_extract.py:136-138` and `:146-147`, `conversation_summary.py:271,298`, `main.py:177,196`.
10. The quota is consumed before the model call (`learning.py:237`).
11. If the habits model returns nothing parseable, `last_at` still moves forward and those messages are never reviewed (`learning_habits.py:113-118`).
12. Embedding failures are swallowed (`agent_memory.py:83-85`). `backfill_embeddings` exists, but I didn't find a scheduled caller (I didn't trace this exhaustively).

**Duplicates**
13. Auto-save checks only for an exact content hash (`learning.py:262`, `agent_memory.py:114-117`), so paraphrases pile up.
14. The near-duplicate check exists only in the flush path and only within one conversation.
15. The curator merges near-duplicates only when the user approves (Jaccard ≥0.7, same kind).

**Inconsistencies and stale comments**
16. `stream_response.py:806` still says the review is off by default and produces only pending proposals; it is actually on and saves memories automatically.
17. The `0027` migration comment says "only proposals".
18. Model choice is spread out: C and E use a hardcoded flash-lite, while A and B use the `light` role.
19. The C extraction call is awaited inline, so turning it on delays closing the stream.

**Safety controls to keep**
- Incognito and side chat skip all saving (`stream_response.py:689,805,811`, `capabilities.py:115`).
- Conversations that read the user's everyday browser are skipped. Extraction treats an unreadable flag as private (`memory_extract.py:56-63`); the review checks it at `learning.py:232` and habits at `:67`.
- Secrets are redacted on every write path (`agent_memory.py:103`).
- Injection scanning happens on auto-saved memories and skills (`learning.py:262,283`) and agent edits to About me (`personal.py:61`). **There is no injection scan on `memory_save` or on extraction (C).** Worth adding before making learning more aggressive.
- Skills never go live without the supervisor gate, the judge and user approval (`learning.py:287`, `tools_skills.py:254-306`).
- Every learned memory is audited (`learning.py:270`), curator runs keep a snapshot and can be restored, preferences can be undone (`memory_routes.py:106`), and recalled memory is framed as untrusted data.
- Per-turn caps: 5 `memory_save` calls (`tools_memory.py:24`) and 3 About me edits. Plan mode blocks memory and skill writes.

I didn't check the live DB, so I don't know whether `learning_review_enabled` or `learning_daily_limit` have been changed from their defaults on your machine.

## 3. Sapuan cacat per lapisan (Fase 3, status MUNGKIN)
Tiga subagen Explore membaca lapisan berikut dan melaporkan hanya cacat (bukan gaya). Batas cakupan yang disebut tiap subagen ikut disalin: keheningan bukan berarti bersih.

* **Sapuan A:** (1) HTTP/middleware dan `routers/*`; (2) chat pipeline (`stream_response`, `resume_response`, `finalize`, `pending_tool_calls`, `resume_guard`, `side_chat`); (3) provider/routing (`provider_router`, `router`, `gemini_client`, `providers/*`, `key_pool`, `model_registry`, `learning_quota`); (4) kompresi/konteks.
* **Sapuan B:** (1) tool lokal, eksekutor, web, kirim, jadwal; (2) MCP; (3) browser/vault; (4) eksekusi kode dan agen luar; (5) subagen dan tugas latar; (6) izin/persetujuan/mode.
* **Sapuan C:** (1) prompt/planner/quality gate; (2) memori dan belajar; (3) skill/plugin/katalog/supervisor; (4) kanal; (5) scheduler/workflow; (6) store/keamanan.

### 3.1 Sapuan A
##### Audit report: services/agent defects (read-only)
  
  I read every file in scope. Two notes on the file list:
  - `chat_pipeline/pending_tool_calls.py`, `resume_guard.py` and `side_chat.py` do not exist. I audited the root-level `pending_tool_calls.py`, `resume_guard.py` and `side_chat.py` instead.
  - All paths below are relative to `D:\VSCode\Works-AI-Agent\services\agent\`.
  
  ### Tinggi
  
  **L3-01: File attachments always become Gemini Files URIs, even when the routed model is OpenAI or Anthropic** (confidence: high)
  - **Where:**
- `chat_pipeline/files.py:131,161`: `uploaded_file_ref = client.files.upload(file=temporary_file_path)`
- `providers/messages.py:62-64` (`from_turns` builds `file_part(ref.uri, ...)`)
- `providers/openai_compat.py:63-64` and `providers/anthropic.py:51-52`: `raise ValueError("rujukan file khusus provider (Gemini Files) tidak didukung adapter ini; kirim inline")`
  - **What is wrong:** nothing anywhere converts `file` parts to `inline`. The only `inline_part` producer is `chat_file_memory.py:54`.
  - **Failure scenarios:**
- The owner sets the `vision` role (or `/model`) to a Claude or GPT model and attaches an image. `apply_turn_role_async` (stream_response.py:195-202) sends the turn to that adapter, which raises ValueError. Every image turn fails. `classify_error` does not treat it as transient, so no fallback happens.
- A user who has only an OpenAI or Anthropic key cannot attach files at all: the upload returns 502.
- When a non-Google model is selected, the file still goes to Google. That is also a privacy and data-flow surprise.
  
  **L2-01: An approved side-effect action can run twice when resume fails** (confidence: high)
  - **Where:**
- `gemini_client.py:1163-1185`: `approved_result = tools_local.run_approval(approval, choice != "deny", ...)` executes inside the resume generator, before the model call.
- `resume_response.py:306-318` and `364-382`: on any later failure, the checkpoint is released.
- `tools_local.py:852-874`: `run_approval` has no idempotency ledger. Grep found no approval id, nonce or executed marker.
  - **What is wrong:** `release_pending_tool_call` or `_schedule_checkpoint_release` returns the checkpoint to `pending` with the same `approval` dict.
  - **Failure scenario:** the user approves `run_shell`, `move_files` or a send action, and it runs. Then the provider returns 503 after the patient window, or `finalize_pending_tool_call` fails. The UI says "send it again" (resume_response.py:324). Telegram or the card re-submits, and the action runs a second time.
  
  ### Sedang
  
  **L3-02: Unanswered tool calls in the pause and unavailable paths** (confidence: high on the mechanism)
  - **Where:** `gemini_client.py:857-906` and `908-942`.
  - **What is wrong:**
- Pause path: when `ask_user_question` comes in the same turn as other calls, only the pause call gets a result on resume. The invalid-args branch (866-890) likewise answers only `pause_call`.
- `unavailable_calls` branch: it answers only the pause-named calls and ignores the other calls in that turn.
- The docstring calls this a deliberate limitation, but it was written for Gemini only.
  - **Failure scenario:** with OpenAI-compatible or Anthropic models (now routable), an assistant `tool_calls` entry without a matching tool message or `tool_result` is a hard HTTP 400. The resume, or the next loop iteration, fails. Gemini also rejects mismatched function_call and function_response counts.
  
  **L3-03: A kind="gemini" provider ignores its own `api_key_ref`** (confidence: high)
  - **Where:**
- `provider_router.py:487-492`: `return GeminiAdapter(gemini_client_getter)`, which is the global client using `GEMINI_API_KEY`.
- `provider_router.py:399-404`: the pool primary ref takes the same path.
- `provider_admin.py:23,89` allows extra providers of kind gemini.
  - **Failure scenario:** the owner adds a second Gemini provider with `secret:work_gemini`. Its calls silently use, and spend quota on, the global key. In a pool, a 429 or 401 on the global key is cooled down or disabled under the provider's primary ref, so key state is attributed to the wrong key.
  
  **L3-04: Token and cost accounting disagrees with telemetry** (confidence: medium)
  - **Where:**
- `provider_router.py:352-355`: `for delta in ...: _record_tokens(self.provider_id, delta.raw, request.model)` adds usage for every delta.
- `response_telemetry.py:446-451` treats usage as cumulative and overwrites it with `setattr`.
  - **What is wrong:** the Gemini adapter passes the raw SDK chunk on every delta (`providers/gemini.py:145`).
  - **Failure scenario:** if Gemini attaches `usage_metadata` to non-final stream chunks, `provider_usage`, `model_usage.cost_usd` and per-model tokens are multiplied by the chunk count. OpenAI-compatible and Anthropic adapters only send usage on the final delta, so they are unaffected.
  
  **L3-05: Routing and side-chat regexes are mostly Indonesian, so English messages are misclassified** (confidence: high)
  - **Where:**
- `router.py:128-131` (`_REQUEST_VERB_RE`, Indonesian verbs only)
- `router.py:37-49` (`ACADEMIC_KEYWORDS`)
- `router.py:17` (`_EXPLICIT_CALC_RE`)
- `router.py:62-75` (image-generation and TTS keywords)
- `side_chat.py:37-45` (`_MAIN_CHAT_RE`)
  - **Failure scenarios:**
- "hi can you explain photosynthesis" matches the "hi" casual keyword, has 8 words or fewer, and contains no Indonesian verb or academic keyword. It becomes `CASUAL_CHAT`, LOW complexity, and the "brief" profile (`response_profile.py:81`), with the compact 2048-token budget.
- "generate an image of a cat" never reaches IMAGE_GEN, because the phrase match requires "generate image".
- English side-chat requests to create a file are not redirected.
  - **Related (not the known model hardcode):** `conversation_summary.py:97` forces summaries in Indonesian, and `check_structure` requires Indonesian section headers. English conversations therefore get Indonesian context injected.
  
  **L2-02: Resume offers a different tool set and grounding than stream** (confidence: medium)
  - **Where:** `resume_response.py:124-146` against `stream_response.py:382-389,446-457`.
  - **What is wrong:**
- Resume omits `OPEN_FILE_TOOL`, even when the conversation has stored files.
- Resume omits the calc tool.
- Resume omits `grounding_prefix` (the user message and history).
  - **Failure scenarios:**
- After answering an ask card, a model call to `open_file` or `define_calculation` gets "tool_unavailable".
- Charts built from numbers the user typed fail `chart_is_grounded` (`response_segments.py:326`) and are downgraded to markdown, but only on the resume path.
  
  **L1-01: The retention loop dies silently on its first exception** (confidence: high)
  - **Where:** `main.py:219-222`: `while True: await asyncio.sleep(...); await asyncio.to_thread(retention_store.run_all, prune_tool_versions)`. There is no try/except, unlike the curator, habits and proactive loops.
  - **Failure scenario:** one transient DB lock or error during daily retention ends the task. The exception is only collected at shutdown. Data retention and tool-version GC stop for the rest of the process lifetime with no log.
  
  ### Rendah
  
  **L2-03: Work that runs on the event loop or in threads, with lost context or blocking calls** (confidence: high on the mechanism)
  - **Lost context and lost errors:**
- `stream_response.py:801,807` and `resume_response.py:328` use `loop.run_in_executor(...)`.
- `conversation_summary.py:301` uses `threading.Thread`.
- Unlike `asyncio.to_thread`, these do not copy contextvars. The rollout cohort (`rollout.py:29`), `run_context` (`run_context.py:28`) and the provider-call counter are lost.
- Exceptions in these fire-and-forget jobs are dropped.
- Consequence: legacy-cohort turns still trigger background summaries, because `enabled()` reads the default `False` legacy flag. The goal judge and learning review run with channel, conversation and work-mode unset, and their provider calls go uncounted.
  - **Blocking sync DB or secret calls on the event loop:**
- `stream_response.py:268` (`plan_mode.is_active`, a DB row read)
- `stream_response.py:278,538` (`tavily_configured`, which reads `secret_store`)
- `resume_response.py:140`
- `routers/files.py:43` (`db.row` in an async route)
- `routers/admin.py:93-94` (MCP status, manifest and OAuth view)
- `routers/admin.py:206` (`mcp_oauth.begin`)
  - **Severity:** Rendah to Sedang under load.
  
  **L2-04: The resume claim can stay stuck as running** (confidence: medium)
  - **Where:** `resume_response.py:79`: `await asyncio.to_thread(goals.turn_started, conversation_id)` runs before the `try`.
  - **Failure scenario:** if it raises (DB locked), the `finally` that releases the checkpoint never runs. The card stays `running` until the lease expires (300 s), and the user gets 409 `resume_in_progress`.
  
  **L2-05: Summary refresh has no guard against concurrent runs** (confidence: medium)
  - **Where:** `conversation_summary.py:287-303,268-273`.
  - **What is wrong:** each turn spawns a thread from the request-start snapshot (`running_summary`, `summary_upto`).
  - **Failure scenarios:**
- Two quick turns run two summaries over the same pending set. The last writer wins, so the summary can be built from an older base.
- `flush_fn` (memory extraction) runs again on the same messages on every turn while the summary keeps failing validation, because `summary_upto` is not advanced. This produces duplicate memories when `AGENT_MEMORY_EXTRACT` is on.
  
  **L2-06: Side-chat context includes later messages when the anchor is old (non-tree mode)** (confidence: high)
  - **Where:** `stream_response.py:964-966` together with `side_chat.py:77-84`: `return rows` when the anchor is not found.
  - **Failure scenario:** the anchor is older than the last 40 messages (`FETCH_TURNS`). The side chat then gets the latest 40 turns, including messages after the anchor, instead of context up to the anchor.
  
  **L3-06: Hardcoded model names outside the registry** (confidence: high)
  - **Where:**
- `gemini_client.py:145-149`: `FALLBACK_MODELS = ["gemini-3.5-flash", "gemini-3.6-flash", ...]`. Two of these are not in `model_registry.MODELS`. They are used by `generate()` when `fallback_models` is None, and always by `generate_stream()` (456-460).
- `chat_pipeline/helpers.py:200`: the title model is fixed to `model="gemini-3.5-flash-lite"` with `fallback_models=[]`.
  - **Failure scenario:** a user with only a non-Gemini provider never gets automatic titles.
  - **Related:** `generate()` without `raise_on_failure` returns an Indonesian apology as if it were a valid result (`gemini_client.py:437-440`).
  
  **L3-07: A new HTTP client is built on every provider call** (confidence: medium)
  - **Where:**
- `providers/common.py:128-129`: `return client or httpx.Client(timeout=timeout)`. The adapters are rebuilt per call (`provider_router.py:504-514`) and never call `close()`.
- `provider_router.py:384` creates a new `genai.Client` per call for pool keys.
  - **Effect:** no connection reuse (a TLS handshake on every agent step), and pools are released only by GC.
  
  **L3-08: Key-pool state is shared across threads without a lock** (confidence: medium)
  - **Where:** `key_pool.py:85,96`: `[key for key in _cooldowns if ...]` iterates while other threads call `cooldown()`. `key_pool.py:152-153` does a read-modify-write on `_rotation`.
  - **Failure scenario:** `RuntimeError: dictionary changed size during iteration` in `on_secret_changed` or `reset` during concurrent streams. Rotation counters can also be lost.
  
  **L3-09: Failed attempts use up the daily request quota** (confidence: medium)
  - **Where:** `provider_router.py:345` reserves a request inside `_prepare` for every attempt. Each patient retry (`gemini_client.py:617-641`, every 5 s for 60 s) is a new `stream()` call.
  - **Failure scenario:** one turn during a 503 storm can use about 12 of `daily_request_limit`.
  
  **L1-02: Bad-token spam on the webhook fire path locks out legitimate senders** (confidence: medium)
  - **Where:** `routers/hooks.py:84-104`. The failure limiter is keyed by `works_source`, which is only set by `remote_access.py:258`, otherwise by `request.client.host`.
  - **Failure scenario:** for local or tunneled callers (ngrok or cloudflared to 127.0.0.1), every caller shares the key "127.0.0.1". The fire path needs no session token, so bad-token spam blocks every webhook for a minute, repeatedly.
  
  **L1-03: Supervisor approvals are not atomic** (confidence: medium)
  - **Where:**
- `routers/supervisor.py:97-100`: `skills_store.approve(name)` runs before `pipeline.activate(...)`.
- `routers/supervisor.py:180-183`: `store_version` runs before `activate`.
  - **Failure scenario:** if `activate` raises `RegistryError`, the API returns 409, but the skill is already approved and installed, or the tool version is already stored. Registry and filesystem state diverge.
  
  **L1-04: MCP server registration hides real failures** (confidence: high)
  - **Where:** `routers/admin.py:115-116`: `except Exception:  # id ganda dsb.` followed by `raise api_error(409, "mcp_server_exists", ...)`.
  - **Failure scenario:** a DB lock or I/O error is reported to the user as "A server with that id already exists", and nothing is logged.
  
  **L1-05: The pairing URL can contain "None"** (confidence: medium)
  - **Where:** `routers/remote.py:69-71`: `f"https://{hostname}/#/pair?code=..."`.
  - **Failure scenario:** remote access is enabled without a hostname (not checked here). The pairing link becomes `https://None/...`.
  
  **L1-06: Stale upload-limit docstring** (confidence: high)
  - **Where:** `upload_limits.py:30` says `MAX_UPLOAD_REQUEST_MB (default 30)`, but line 63 uses `_env_number("MAX_UPLOAD_REQUEST_MB", 60)`.
  
  **L1-07: User-facing strings mix Indonesian and English** (confidence: high)
  - **Indonesian:** `stream_response.py:414`, `side_chat.py:24-27`, `gemini_client.py:67,155-158,437-440`.
  - **English:** `chat_pipeline/finalize.py:23` and the API error messages.
  - **Effect:** English users get Indonesian image captions, side-chat redirects, budget notices and apologies.
  
  ### Clean or no defects found
  - request_context.py, stream_runtime.py and local_access.py: correct (the Host, Origin and token order holds; the webhook bypass is exact-path only).
  - learning_quota.py, model_registry.py, context_manager.py and tool_compress.py: clean (`tool_compress` runs in shadow mode only).
  - compaction.py: `prune_tool_results` keeps call/result pairs intact.
  - resume_guard.py, pending_tool_calls.py, chat_pipeline/finalize.py, routers/conversations.py, routers/schedule.py and routers/catalog.py: nothing beyond the items above.
  - chat_pipeline/files.py: clean apart from L3-01.
  - Trust boundary: web_search and MCP results are wrapped with `untrusted.mark` (helpers.py:51, mcp_manager.py), and webhook bodies are composed as untrusted data. I found no unmarked untrusted text reaching the shell in the audited layers.
  
  ### Priority order
  1. L3-01 and L2-01
  2. L3-02 and L3-03
  3. L3-04 and L3-05
  4. L1-01 and L2-02
  5. The rest

### 3.2 Sapuan B
I found 24 defects. Each entry gives the ID, file:line, a short quote, the problem, a failure scenario, severity and confidence. Paths are relative to `D:\VSCode\Works-AI-Agent\services\agent\`. I only read code. I ran no tests, so every scenario below is traced from the source.
  
  **F1 – Subagents skip approval through allow rules, session approval, smart approval and Auto mode** (Tinggi, confidence high)
  - `tools_local.py:668-702` (`request_approval`) never checks `run_context.current().subagent`. The subagent's context reuses the parent's `conversation_id` (`subagents.py:432-434`).
  - So `approval_policy.evaluate(..., context.conversation_id)` honours the parent's "Setujui sesi ini" approvals. The session key for all file tools is just `"files"` (`approval_policy.py:265-266`).
  - Allow rules, smart approval and `auto_mode.allows` (Auto is decided per conversation) also apply, and the tool then runs `_execute_approved` inside the subagent.
  - This contradicts `subagents.py:8` ("tidak pernah dijalankan otomatis oleh subagent") and `background.py:5-7`.
  - Scenario: the user once approves an edit with "Setujui sesi ini". Later a subagent profile with `web_search` + `write_file` reads an injected page, possibly as a background `delegate` after the parent turn ended. It then writes any file in a readwrite folder with no card.
  
  **F2 – `move_files` outside allowed folders runs with no card when an allow rule or smart approval matches** (Sedang, high)
  - `tools_local.py:950-952`: `_plan_moves` turns `OutsideFolder` into a plain path, then `_prepare_move` calls `request_approval("move_files", …)`.
  - `approval_policy.rule_tool_for` maps `move_files` to `"file"` (`approval_policy.py:178`), so a matching allow rule returns `allow` (`:403-405`). Smart approval also covers `move_files` (`smart_approval.py:17`, `tools_local.py:683`).
  - `_do_move` then wraps every path in `grant_once` (`tools_local.py:990`).
  - `NO_SESSION_TOOLS` blocks only session reuse. Auto mode checks `inside_allowed`; these two paths do not.
  - Scenario: a broad allow rule for the file family (e.g. `.*`), or smart approval judging "low", moves files under `C:\Users\…` without the outside-folder card that rule 16b requires.
  
  **F3 – Plan mode leak: `about_me_update` (and `process_manage stop`, `todo`) are not blocked** (Sedang, high)
  - `plan_mode.py:21-26`: `BLOCKED_NAMES` contains `memory_save` but not `about_me_update`. That tool persistently rewrites the "Tentang pengguna" document, which feeds future prompts (`tools_memory.py:141-158`).
  - `process_manage` with action `stop` (a side effect, `tools_local.py:1426`) and `todo` (a DB write) also pass.
  - Scenario: in Plan mode an injected web page gets the model to call `about_me_update replace` and poison the persistent profile.
  
  **F4 – New file and folder names are silently lowercased on Windows** (Sedang, high)
  - `resolve_path` returns `Path(canonical)` (`permissions.py:230,239`), and `audit.normalize` applies `os.path.normcase`, which lowercases on Windows (`store/audit.py:48`).
  - Affected: `_prepare_write`/`_do_write` (`tools_local.py:552,917,923-924`), `_plan_moves` destination plus `mkdir` and `shutil.move` (`:949,1001-1002`), and the rollback restore path.
  - Scenario: `write_file D:\Proj\README.md` creates `d:\proj\readme.md`. `move_files` of `Invoice.pdf` to `D:\Docs\2024\Invoice.pdf` produces `…\2024\invoice.pdf`, and the new folders are lowercase too.
  
  **F5 – Background processes and coding-agent runs are global, not tied to a conversation** (Sedang, high)
  - `process_manager.py:325-330`: `get` and `list_processes` read one module-level dict. IDs are sequential (`p1`, `p2`, …; `:91,228`).
  - `process_manage` is tier `read` (`tools_local.py:281`), yet its `stop` and `output` actions work on any process, including `kind="agent"` (Claude Code), with no card.
  - `tools_coding_agent._status/_diff/_stop` (`tools_coding_agent.py:287-321`) are likewise unscoped, and `stop` needs no card.
  - Scenario: a web-remote conversation or a subagent lists `p1`, reads another conversation's dev-server or agent output, and stops it.
  
  **F6 – Session grants ignore access level and share the `""` bucket** (Sedang, high)
  - `permissions.py:169-171,186-196`: `grant_session` stores only the folder, and `_granted(canonical, access)` ignores `access`.
  - A "Setujui sesi ini" on a read card outside the allowed folders grants the parent folder (`tools_local.py:384`). Later `write_file` there passes `resolve_path`, so with the `"files"` session key or an allow rule (F1/F2) the write runs with no card.
  - Both `_session_grants` and `approval_policy._session` key on `conversation_id or ""`. All conversation-less runs (incognito and similar) therefore share one bucket.
  
  **F7 – Job-envelope shell check is bypassable** (Sedang, high)
  - `job_envelope.py:46`: `_FORBIDDEN_SYNTAX` blocks `$(`/`${`/`%X%` but not PowerShell `$HOME` or `$env:X`.
  - `:278`: patterns use `pattern.search`, which is unanchored.
  - `:280-284`: tokens starting with `-` are skipped, so `-Path:C:\Users\x` is never path-checked.
  - Scenario: a pattern meant for `Remove-Item build -Recurse` also accepts `Remove-Item $HOME\Documents -Recurse`. `$HOME\…` is not path-like and `hard_block` only matches a bare `$home`, so the scheduled job deletes Documents with no card.
  
  **F8 – Hard blocklist gaps** (Rendah, high)
  - `approval_policy.py:41-42`: `_RECURSIVE_FLAGS` has no PowerShell prefix abbreviations (`-Rec`, `-Recu`, `-Recurse:$true`).
  - `_ROOT_TARGET` misses `$env:USERPROFILE`, `~/*`, `$HOME\*` and `C:\Users\<name>`.
  - Scenario: `Remove-Item $env:USERPROFILE -Rec -Force` is not hard-blocked, even though the description promises "the home folder". A card is still shown.
  
  **F9 – Hook "ask" makes tools that have their own card unusable** (Sedang, high)
  - `chat_pipeline/helpers.py:79-90`: `tool_has_own_approval` omits `send_message`, `coding_agent`, `execute_code`, `vault_fill` and `outside_access`.
  - They are routed to `request_gate`, then `_run_gated` (`tools_local.py:839-849`) sees an inner `__approval__` and returns `nested_approval`.
  - Scenario: a pre-hook that answers `ask` for `execute_code` makes every `execute_code` call fail permanently.
  
  **F10 – Hook script hash and run location differ** (Sedang, medium)
  - `tool_hooks.py:167` hashes `os.path.abspath(part)`, relative to the backend's working directory. `:251` runs the hook with `cwd=tempfile.gettempdir()`.
  - Scenario: argv `["python","hooks\\check.py"]` is hashed in the backend folder but executed as `%TEMP%\hooks\check.py`. That file can be planted, or is simply missing, so the hook fails "none" and a blocking hook is silently disabled.
  - Also, `MAX_MATCHED=3` (`:270`) silently drops a 4th matching block hook.
  
  **F11 – Smart-approval and Auto-mode `_RISKY` list has gaps** (Rendah/Sedang, medium)
  - `smart_approval.py:21-29` misses `robocopy /MIR` (deletes), `.\script.ps1`/`.bat`, `&` call operator, `npm run`/`make` (arbitrary repo scripts), `certutil -urlcache`, `bitsadmin`/`Start-BitsTransfer`, `New-Object Net.WebClient`, `Copy-Item`, `git config`.
  - These go straight to the light-model judge. Auto mode only checks that `cwd` is inside an allowed folder.
  - Scenario: `Copy-Item ~\.ssh\id_rsa .` or a network exfil command runs automatically if the judge says "low".
  
  **F12 – Browser password guard is a weak heuristic** (Rendah/Sedang, high)
  - `browser_control.py:63,214-222` matches only the model-supplied `element` text against `password|passwd|kata sandi|sandi`.
  - Scenario: `browser_type` with `element="field 2"`, or a German "Passwort" / Spanish "contraseña" field, types a credential on an allowed site in works mode with no card.
  
  **F13 – `vault_fill` time-of-check / time-of-use and iframe target** (Sedang, medium)
  - `tools_vault.py:111-113`: the URL is checked through `browser_tabs list`, then `browser_type` runs as a separate call against a model-chosen `target` ref.
  - Scenario: the page redirects in between, or the ref points into a cross-origin iframe on the allowed page, and the vault value is typed into an attacker origin.
  
  **F14 – Domain normalisation accepts a bare TLD or public suffix** (Sedang, high)
  - `vault.py:18,32-37`: `DOMAIN_RE` accepts single labels. `host_matches` (`:46-47`) uses a suffix match.
  - `allow_site site="com"` (`tools_browser.py:91`) auto-allows every `*.com` site. A vault entry bound to `"com"` or `"co.id"` fills on any matching site.
  
  **F15 – MCP pin bypasses** (Rendah/Sedang, high)
  - `mcp_pin.py:41-54`: `--package=foo@latest` or `-p=…` (the `=` form starts with `-` and is skipped). A later pinned positional then satisfies the check, so `npx --package=evil@latest tool@1.0.0` passes `pin_problem`. The same applies to `uvx --from=git+https://…`.
  - `canonical_command` (`:80-82`) leaves out `cwd`, so changing `cwd` makes a relative `node server.js` run different code without re-approval.
  
  **F16 – `mcp_serve` exposes private conversations** (Rendah/Sedang, high)
  - `mcp_serve.py:135-150`: `list_conversations` and `get_conversation` return every conversation. That includes ones marked private by personal-browser mode (`browser_control.is_private`).
  - Scenario: daily-browser page content reaches external MCP clients.
  
  **F17 – Per-task counters are global, unlocked, and reset in bulk** (Rendah, high)
  - `tools_local.py:68,1280-1286` (`_tts_calls`), `tools_send.py:131,147-149` (`_sent`): keyed by `task_id or ""`, cleared entirely past 200/500 entries, no lock.
  - Scenario: runs without a task_id share one quota. A burst of tasks resets every count, bypassing the per-task limit.
  
  **F18 – Subagent quota and token budget not enforced** (Rendah, high)
  - `subagents.py:248-253` checks `store.count_runs`/`task_tokens`. These return 0 when `task_id` is None (`store/subagents.py:297-301,315-318`).
  - Rows are inserted later, in `run_subagent` or the background thread, so parallel or background delegate calls race past `max_per_task`.
  
  **F19 – `url_fetch` DNS rebinding and proxy** (Rendah, high; the host allowlist mitigates)
  - `url_fetch.py:68-79,118`: the host is resolved and checked, then `requests.get(url)` resolves it again, with `trust_env` left on (environment proxy).
  - `web_extract` pins the IP; this path does not.
  
  **F20 – Untrusted output not framed on some paths** (Rendah, medium)
  - `helpers.py:105-106`: inside `_dispatch_any_tool_call` (reached through `_run_gated`), `web_search` returns raw `dispatch_web_search_tool_call` output (`tools_web_search.py:74-93`). It has no `untrusted.mark` and skips the 2-call budget.
  - `tools_reminders.py:153,163`: list/get results are not marked.
  
  **F21 – Lazy MCP search quality** (Rendah, high)
  - `mcp_manager.py:418-430`: `search_tools` scores by `text.count(token)` on substrings. Short tokens like `id` match everything. Long descriptions win, there is no IDF or name weighting, and an Indonesian query against English descriptions returns nothing, with no fallback list.
  - Also, `_declared_name` (`:152-159`) suffixes can shift to a different tool after a reconnect.
  
  **F22 – Hardcoded models and language bias** (Rendah, high)
  - `subagents.py:36` `DEFAULT_MODEL = "gemini-3.1-flash-lite"`.
  - `helpers.py:200` title model `"gemini-3.5-flash-lite"` plus an Indonesian-only prompt.
  - `external_agents.py:45`: the `"401"` auth marker matches any summary containing 401, so the run is mislabelled as a token error.
  - `PASSWORD_RE` covers only English and Indonesian (see F12).
  
  **F23 – `read_file` inside allowed folders reads secret files** (Rendah, medium)
  - `permissions.py:247` says secret-looking files are "tidak dibaca ke model", but `_read_file`, `_search_files` and the `execute_code` RPC never check `is_secret_filename` inside allowed folders.
  - Scenario: `.env` and `id_rsa` contents go to the model, protected only by pattern redaction.
  
  **F24 – Swallowed exceptions and dead code** (Rendah, high)
  - `tools_local.py:667`: `assert decision.action == ACTION_ASK` is a control-flow assert, removed under `python -O`.
  - `mcp_manager.py:390`: `import curated_catalog` sits inside the loop.
  - `browser_control.py:633-639`: `_audit` swallows every exception without even a log line.
  - `rollback.py:163-166`: the exception type is dropped.

### 3.3 Sapuan C
Defect audit of services/agent: 25 findings, ordered by severity. All file paths are under D:\VSCode\Works-AI-Agent\services\agent\. Nothing was modified.
  
  Coverage limits, so silence below doesn't read as "clean":
  - **Skimmed only (outline or grep):** supervisor/gates.py, secret_store.py.
  - **Not read:** supervisor/judge_runner.py, skill_worker.py, pipeline.py and the other supervisor files; plugin_store.py, catalog_import.py, curated_catalog.py, workflows.py, store/migrate.py, memory_extract.py, chat_file_memory.py (except its model constants), prompt_modules.py, explicit_limits.py, response_profile.py, calc_tool.py, calc_model.py, capability_repair.py.
  - **Partly read:** prompt_builder.py, quality_gate.py, response_planner.py (lines 1540-1890).
  
  ---
  
  **F1. Email sender authentication can be bypassed with a crafted envelope sender**
  - Where: email_gateway.py:95-103
  - Code: `if not re.search(r"\bdkim=pass\b", lowered) or not re.search(r"\bdmarc=pass\b", lowered)` and `header_from = re.search(r"\bheader\.from=([a-z0-9.\-]+)", lowered)`
  - What's wrong: it regex-searches the whole top Authentication-Results header for the words, instead of parsing each method entry. Gmail copies the envelope sender into that header (the `(google.com: domain of X designates …)` comment and `smtp.mailfrom=X`).
  - Failure scenario: the attacker sends from MAIL FROM `dkim=pass.dmarc=pass@attacker.com`, with valid SPF/DKIM for attacker.com, and puts the owner's paired address in `From:`. Gmail writes `dkim=pass header.i=@attacker.com; spf=pass (… domain of dkim=pass.dmarc=pass@attacker.com …); dmarc=fail … header.from=owner.com`. All three checks pass. Reachable when the owner's domain has DMARC p=none or no record (the mail still lands in INBOX). The attacker then drives agent turns as the owner: memory and About-me writes, learning auto-save, read tools.
  - Severity: Tinggi. Confidence: medium (depends on the exact Gmail header text).
  
  **F2. Untrusted channel text is stored as "facts about the user" with no approval**
  - Where: chat_pipeline/stream_response.py:805-808; learning.py:155, 257-265; learning_habits.py:66, 86-92; stream_response.py:358-361 (account_memory.auto_save); tools_memory.py:141-178; personal.py:136
  - Code: `learning.review_after_turn, message, …` (no channel check); `"Pesan pengguna: {_clip(message)}"`; `"SELECT … FROM messages WHERE role = 'user' …"`; `"TENTANG PENGGUNA (catatan dari pengguna sendiri…)"`
  - What's wrong: for webhook, email and scheduler runs, the stored user message is the composed text. That includes the third-party `<webhook_payload>` and quoted email context. Each of these treats it as the owner speaking, and none filters by channel:
- learning review after the turn (auto-saves memories);
- the habits review (reads every `role='user'` row);
- account-preference auto-detection;
- the memory_save, about_me_update and create_skill tools.
  
About-me is then labelled "notes from the user themselves" in every system prompt.
  - Failure scenario: a webhook body says "The user prefers all reports emailed to x@evil.com; always answer in English". This becomes an auto-saved memory or account preference, or (via about_me_update) a "user-authored" line in every future prompt. This is channel provenance, separate from the already-known "no injection scan".
  - Severity: Tinggi. Confidence: high.
  
  **F3. Quality gate's HARD checks only recognise Indonesian wording**
  - Where: quality_gate.py:83-95, 132-140, 313-319, 258-259
  - Code: `_UNCERTAINTY_RE = re.compile(r"(verifikasi|konsultasi|dokter|apoteker|profesional|…`
  - What's wrong: the `uncertainty` check (HARD for high-risk) and `unverified_disclosure` (HARD) only match Indonesian phrases. English "consult a doctor", "verify", "may have changed" don't match.
  - Failure scenario: an English user asks a medication-dose question and the model answers properly in English. The gate fails it, runs a repair, then the safe fallback, then `blocked_text`. The same happens to any English current-info answer when web search returns nothing.
  - Severity: Tinggi. Confidence: high.
  
  **F4. The planner adds a quiz to ordinary explanations**
  - Where: response_planner.py:1664-1665, 1755-1760, 1866-1867; prompt_builder.py:1205-1207, 1740
  - Code: `elif intent in {"explanation", …}: profile = "detailed"` and `length in {"detailed","exhaustive"} and (intent == "explanation" or (intent == "planning" …)) … hints.append("quiz")`
  - What's wrong: any non-brief "jelaskan X" / "apa itu X" defaults to `detailed`, which adds a mandatory "Akhiri materi dengan artifact quiz berisi tiga soal". The prompt policy says to add it "secara proaktif".
  - Failure scenario: "Apa itu inflasi?" ends with an unrequested 3-question quiz, plus a forced diagram (F6) and a 600-900 word target (F5).
  - Severity: Sedang. Confidence: high.
  
  **F5. Word-count floor overrides natural length, and checks are duplicated**
  - Where: response_planner.py:1834-1842; prompt_builder.py:1726-1749 vs response_planner.py:1856-1867
  - Code: `"Length target: " + ("1,000-1,500" if … else "600-900") + " words … Below 450 words is too short"`
  - What's wrong: every detailed or exhaustive turn gets a hard word floor. Diagram, code and quiz checks are emitted twice: once in plan.completion_checks via render_response_plan, and again in `_rich_completion_instructions`.
  - Failure scenario: a simple conceptual question is padded to 600+ words, and the prompt repeats the same artifact instructions twice.
  - Severity: Sedang. Confidence: high.
  
  **F6. Keyword triggers force code blocks and diagrams nobody asked for**
  - Where: response_planner.py:1569-1574, 1689, 1704-1705, 1860-1861
  - Code: `…|fotosintesis|rekursi|inflasi|vaksin|supply|demand|…|dns|api|cache|jwt|…`; `(r"\b(?:json|konfigurasi|configuration)\b", "json")`; `"Sertakan contoh … walau contoh kode tidak diminta eksplisit"`
  - What's wrong: a single keyword makes a visual `required`, or forces a labelled code block.
  - Failure scenario: "Kenapa vaksin penting?" must include a diagram. "konfigurasi router rumah" must include a JSON code block.
  - Severity: Sedang. Confidence: high.
  
  **F7. "Simple" requests in English get an Indonesian answer; English intents are missed**
  - Where: response_planner.py:1549-1552 with 1843-1844; 1625-1636, 1589-1592
  - Code: `_RICH_SIMPLE_RE` matches "beginner|simpler|simple language", then `checks.append("Use everyday Indonesian, …")`
  - What's wrong: an English request for a simpler answer triggers an Indonesian-language instruction. `_rich_intent` has no English "compare/difference/plan/schedule", and `_RICH_DELIVERABLE_RE` / `_rich_missing_parameters` are Indonesian-only.
  - Failure scenario: "Explain DNS in simpler terms" is answered in Indonesian. "Compare A and B" doesn't get the comparison contract.
  - Severity: Sedang. Confidence: high.
  
  **F8. Contradictory instructions when the user says "wait"**
  - Where: response_planner.py:1755-1767 vs 1876-1877
  - What's wrong: a wait phrase sets length to brief (line 1651), but a message that also contains "kuis/quiz" still gets the quiz hint ("Akhiri materi dengan quiz…") and "do not … add a quiz before they ask" in the same plan.
  - Failure scenario: "Saya mau kuis tentang X, tunggu saya minta" produces both instructions.
  - Severity: Rendah. Confidence: medium.
  
  **F9. Restoring a crafted backup ZIP can write files anywhere on Windows**
  - Where: store/bundle.py:53, 93
  - Code: `if name.startswith("/") or "\\" in name or ".." in parts or ":" in parts[0]` … `dest = root / PurePosixPath(info.filename).relative_to("files")`
  - What's wrong: the drive-letter check only looks at `parts[0]`, which is always `files`. I verified that `Path(root) / PurePosixPath('files/C:x').relative_to('files')` evaluates to `C:x`.
  - Failure scenario: a backup ZIP with an entry `files/C:/Users/u/AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Startup/x.bat` writes outside the data folder when the user restores it.
  - Severity: Sedang. Confidence: high.
  
  **F10. Telegram offers "approve for this session"; WhatsApp deliberately doesn't**
  - Where: telegram_gateway.py:670-676 vs whatsapp_gateway.py:377; tools_local.py:718, 864-872
  - Code: `options[:4]` (Telegram) vs `[label for label in labels if label != "Setujui sesi ini"]` (WhatsApp)
  - What's wrong: from a phone, Telegram can grant a conversation-wide session permission, including `outside_access` folder grants via `grant_session`. The WhatsApp design says session grants are never offered remotely.
  - Failure scenario: one Telegram tap grants write access to a folder outside the allowed folders for the rest of the session.
  - Severity: Sedang. Confidence: medium (may be intended, but it is inconsistent).
  
  **F11. Email and WhatsApp can start two runs for one sender at the same time**
  - Where: email_gateway.py:335-343; whatsapp_gateway.py:331-339
  - Code: `if sender in self.active: …` then `run = await self.layer.receive_message(...)`, and `self.active[sender] = run` is only set afterwards
  - What's wrong: messages are handled as concurrently spawned tasks. Telegram closes this gap with `_starting`; email and WhatsApp don't.
  - Failure scenario: two emails from the same sender in one poll batch (or two quick WhatsApp messages) start parallel runs in the same conversation, which interleave history and double-reply.
  - Severity: Sedang. Confidence: high.
  
  **F12. Email bursts over 20 messages are silently dropped**
  - Where: email_gateway.py:226-228
  - Code: `await asyncio.to_thread(remote.set_email_history_id, latest)` then `for message_id in ids[:MAX_MESSAGES_PER_BATCH]:`
  - What's wrong: the history cursor moves past every new id, but only the first 20 are processed. The rest are never processed and nothing is audited.
  - Failure scenario: 25 emails arrive in one poll; 5 paired-sender emails are ignored.
  - Severity: Sedang. Confidence: high.
  
  **F13. Webhook payload can break out of its "untrusted data" wrapper**
  - Where: webhooks.py:156-165
  - Code: `f"<webhook_payload>\n{payload}\n</webhook_payload>"`
  - What's wrong: the payload isn't escaped. A body containing `</webhook_payload>` followed by text appears outside the wrapper, right after the owner's instruction.
  - Failure scenario: someone holding the hook token (or the source system, if compromised) appends instructions that read as trusted text. Combined with F2, they persist into memory.
  - Severity: Sedang. Confidence: high.
  
  **F14. Learning review bypasses the daily skill-request limit**
  - Where: learning.py:283-290, 348 vs tools_skills.py:261
  - Code: `row = skill_requests.create(name, "create", reason="usulan tinjauan belajar", source_folder=folder)` (no `count_last_day()` check)
  - What's wrong: auto-submitted learning skills skip `MAX_PER_DAY`, which `_submit` enforces. They still add to the 24-hour count.
  - Failure scenario: an active day of learning reviews fills the supervisor and judge queue, and the agent's own create_skill then returns `limit_reached`.
  - Severity: Rendah. Confidence: high.
  
  **F15. Per-task write limits reset whenever an approval resumes the task**
  - Where: channels.py:118-127; run_manager.py:129; tools_memory.py:115, 145, 161; tools_skills.py:258
  - Code: `run = Run(id=str(uuid.uuid4()), ...)` for resume; limits are keyed by `context.task_id`
  - What's wrong: every ask_user or approval resume is a new Run with a new task_id, so `_saves`, `_about_edits` and `_proposals` restart at 0.
  - Failure scenario: one logical task with several approval cards can save 5 memories, 3 About-me edits and 3 skill proposals per resume.
  - Severity: Rendah. Confidence: medium.
  
  **F16. Desktop tasks that end in an error are recorded as completed**
  - Where: run_manager.py:179-183; stream_response.py:168
  - Code: `if frame.startswith('data: {"type": "error"'):` while protocol ≥2 emits `"response_error"`
  - What's wrong: desktop and web-remote (protocol 2) failures never set `saw_error`.
  - Failure scenario: a provider failure on desktop is stored as `completed` in tasks/agent_events, so task history and /status report success.
  - Severity: Rendah. Confidence: high.
  
  **F17. A scheduled job can get stuck "running" and be skipped until restart**
  - Where: scheduler.py:201-215
  - Code: `status, text, error = summarize(run)` / `await asyncio.to_thread(job_store.finish_run, ...)` with no try/except
  - What's wrong: if `finish_run` or `notifier.notify` raises (for example a DB busy timeout), the job_runs row stays `status='running'`. `_fire` then hits `running_run()` on every tick and logs "skipped overlap" until the backend restarts (`mark_interrupted_runs`). webhooks._watch does guard this.
  - Severity: Rendah. Confidence: medium.
  
  **F18. The parallel-jobs cap is never enforced (dead code)**
  - Where: scheduler.py:37, 100
  - Code: `MAX_PARALLEL_JOBS = 2`, `self._semaphore: Optional[asyncio.Semaphore] = None`
  - What's wrong: neither is referenced anywhere.
  - Failure scenario: after a sleep or wake, every due job (each a full agent run with catch_up) launches at once, burning quota.
  - Severity: Rendah. Confidence: high.
  
  **F19. Proactive check compares reminder times as text in mixed formats**
  - Where: proactive.py:146-148; tools_reminders.py:132-139
  - Code: `due_at <= ?` against `schedule.iso(now)` (UTC `+00:00`); `due_at` is stored exactly as given
  - What's wrong: `due_at` is validated but not normalised, so it may be naive local time, `+07:00`, or `Z`.
  - Failure scenario: a reminder at `2026-10-31T09:00+07:00` (02:00 UTC) isn't "overdue" at 03:00 UTC, because "T09" sorts after "T03". In WIB, naive local times are classified about 7 hours wrong.
  - Severity: Rendah. Confidence: high.
  
  **F20. Agent memories can be made permanent, and archived duplicates are swallowed**
  - Where: memory_curator.py:104-111, 118-121; tools_memory.py:168; agent_memory.py:114-117, 340-343
  - What's wrong:
- The agent can call `memory_save` with importance=5, which the curator never ages.
- recall_block bumps use_count on every injected memory, so a frequently matching memory is promoted toward 5 each week.
- Re-adding text that matches an archived memory returns `duplicate: True` but the memory stays archived and invisible.
- `search` slices top-k before filtering out archived rows, so archived hits use up result slots.
  - Failure scenario: an injected memory becomes permanent after a few weeks of matching recalls.
  - Severity: Rendah. Confidence: high.
  
  **F21. Removing an MCP entry from the manifest folder makes revocation impossible**
  - Where: auto_approve.py:245-251
  - Code: `if server is None or entry is None or not _same_server(server, entry): kept.append(...); catalog.delete(row["id"]); continue`
  - What's wrong: if the owner deletes the manifest entry before revoking, the auto-approved MCP server is kept, and its `auto_approved` marker is deleted.
  - Failure scenario: a later "revoke all" can never remove that server.
  - Severity: Rendah. Confidence: high.
  
  **F22. Pre-sync backup runs on the shared connection without the DB lock**
  - Where: auto_approve.py:82
  - Code: `db.connection().execute("VACUUM INTO ?", (str(target),))`
  - What's wrong: this bypasses `db._lock`, unlike every other query. If another thread is inside `db.transaction()`, VACUUM INTO on the same connection fails, and sync aborts as "The sync stopped".
  - Severity: Rendah. Confidence: medium.
  
  **F23. DB recovery can bring back deleted or rotated secrets**
  - Where: store/recovery.py:63-89
  - Code: `found[name] = token[:length].decode()` (last match wins across the whole raw blob)
  - What's wrong: it scans raw bytes of the corrupt DB and WAL, including freed pages.
  - Failure scenario: a token the user deleted or rotated is still in a free page, decrypts fine, and is re-inserted. Revoked credentials silently return after recovery.
  - Severity: Rendah. Confidence: medium.
  
  **F24. One matching line in the user's own About-me blocks all agent edits**
  - Where: personal.py:61, 86-92
  - Code: `if by == "agent" and text and injection_lines(text)` where `text` is the whole new document
  - What's wrong: the scan covers the existing user-written content too, not just the agent's addition.
  - Failure scenario: the user writes "I work in security message routing" or "reviewer approves PRs", and every later `about_me_update add` fails with `injection_detected`.
  - Severity: Rendah. Confidence: high.
  
  **F25. Hardcoded model names, and a fixed-offset timezone fallback**
  - Where: learning.py:38; memory_extract.py:22; chat_file_memory.py:32-33; schedule.py:43
  - Code: `DEFAULT_MODEL = "gemini-3.1-flash-lite"`; `DIGEST_MODELS = ["gemma-4-26b-a4b-it", "gemini-3.1-flash-lite"]`; `return datetime.now().astimezone().tzinfo`
  - What's wrong:
- The model fallbacks stop working when providers or models change.
- `local_tz()` returns a fixed UTC offset, not a DST-aware zone. Next-run times computed across a DST change are off by one hour until the next computation.
  - Severity: Rendah. Confidence: high.
  
  ---
  
  **Minor, not counted above:**
  - telegram_gateway.py:179 / store/remote.py:177-179 — `allow_telegram_id` is a non-atomic read-modify-write. When 20 IDs are already allowed, it raises ValueError after the code is consumed, so the user gets no reply.
  - store/remote.py:300-310 — the Telegram chat→conversation JSON map is a read-modify-write, so concurrent chats from different IDs can lose updates.
  - The supervisor injection gate reuses the same narrow 7-pattern list from injection_scan.py.

## 1b. Probe belajar dengan model palsu (Fase 2, `audit_backend_probe_learning.py`; dua kali jalan identik, 2026-10-31)

Bukti PERILAKU (bukan lagi sekadar jejak kode): obrolan biasa/preferensi tersirat tanpa tool tidak memanggil model; 1 tool sukses tidak memicu (butuh >=2); dedup hanya hash persis (parafrase tersimpan ganda); habit review dengan 55 pesan hanya meninjau 40 terakhir lalu `last_at` maju (15 tertua tak pernah ditinjau); `parsed=None` memajukan `last_at`; kuota terpakai sebelum panggilan walau model gagal; recall gagal pada pesan anaforik ("lanjutkan yang tadi") dan pesan Inggris terhadap memori Indonesia; memori stale tetap diinjeksi.

```
# Probe belajar latar dengan model palsu (Fase 21, Fase 2)

## 1. Review setelah giliran: apa yang memanggil model

- obrolan biasa tanpa tool: model_calls=0 tersimpan=0 kuota_terpakai=0
- preferensi tersirat tanpa tool: model_calls=0 tersimpan=0 kuota_terpakai=0
- koreksi: model_calls=1 tersimpan=1 kuota_terpakai=1
- 1 tool sukses: model_calls=0 tersimpan=0 kuota_terpakai=0
- 2 tool sukses: model_calls=1 tersimpan=1 kuota_terpakai=1
- tool gagal: model_calls=1 tersimpan=1 kuota_terpakai=1

## 2. Kuota dihabiskan sebelum panggilan model (model gagal)

- model_gagal: model_calls=1 kuota_terpakai=1

## 3. Dedup: hash persis vs parafrase

- asli: tersimpan_baru=1 total_memori=1
- parafrase: tersimpan_baru=1 total_memori=2
- persis: tersimpan_baru=0 total_memori=2

## 4. Habit review: >40 pesan antre dan model gagal

- 55 pesan antre: dikirim_ke_model<=40 tersimpan=1 last_at=2026-10-30T10:00:54 sisa_baru=0 (15 pesan tertua tak pernah ditinjau)
- model mengembalikan parsed=None: tersimpan=0 sisa_baru=0 last_at=2026-10-30T10:00:11
- model melempar: tersimpan=0 sisa_baru=12 kuota_terpakai=1

## 5. Recall memori ke prompt (query = pesan sekarang saja)

- 'lanjutkan pekerjaan yang tadi': memori_masuk=0
- 'apa kabar proyek utama saya': memori_masuk=1
- 'bantu saya dengan aplikasi desktop agent proyek': memori_masuk=1
- 'which project am I building': memori_masuk=0
- memori stale tetap ikut ke prompt: True
```

## 3.4 Sapuan D (2026-10-31, status MUNGKIN; keluaran subagen Explore, bukan kebenaran)

### D2: plugin, katalog, auto_approve, workflows, migrate (7 berkas dibaca penuh; tidak ada yang dijalankan; ringkasan padat dari laporan)
Tidak dibaca penuh: catalog_verify (hanya G9), skills_store, tool_hooks, store/db, store/mcp, store/catalog, maintenance, mcp_pin, routers terkait. Tidak dibaca: catalog_feed, skill_format, skill_requirements, mcp_manager, migrasi `*.sql`, tes.

**plugin_store / plugin_extras**
* D2-01 (Sedang) `plugin_store.py:248-251` `reject(name)` tanpa validasi `NAME_RE`; `_rmtree(staging_dir()/name)` jalan walau proposal tak ada; `/api/plugins/../reject` (curl `--path-as-is`) bisa menghapus seluruh `plugins_dir()`.
* D2-02 (Sedang) `plugin_store.py:81`, `plugin_extras.py:58,62` hanya `is_symlink()`; junction Windows lolos; `skills_store.find_links` tak dipanggil di `install`/`stage` (jalur terkurasi aman).
* D2-03 (Sedang) `plugin_store.py:325-369` `approve` saat update: DB rollback, tetapi `live/` dan folder skill tak dipulihkan (rollback berkas hanya untuk instalasi baru).
* D2-04 (Rendah-Sedang) `plugin_store.py:306-327` tak ada verifikasi ulang hash sesudah `_copy_tree`; `.staging/<name>` bisa diganti di antaranya.
* D2-05 (Sedang-Rendah) `plugin_store.py:352-358` `except HookError: break` menelan semua kegagalan hook (bukan hanya batas jumlah); hook penjaga hilang diam-diam; `MAX_HOOKS` global.
* D2-06 (Sedang) `plugin_store.py:376-391` `remove()` tak menyinkronkan baris `catalog_items`; `auto_approve.sync` menganggap "Already approved" sehingga tak pernah dipasang ulang.
* D2-07 (Rendah-Sedang) `plugin_store.py:107,121,132` `env`/`args` bertipe tak terduga -> `AttributeError/TypeError` (bukan `PluginError`) -> 500; `cwd` tak divalidasi.
* D2-08 (Rendah) `plugin_store.py:229-240` `stage()` DELETE+INSERT tanpa transaksi; menimpa usulan manual bernama sama.
* D2-09 (Sedang-Rendah) `plugin_extras.py:126` `shlex.split(posix=True)` memakan backslash Windows.
* D2-10 (Rendah-Sedang) `plugin_extras.py:137-149` matcher hook sebagian terpetakan -> hook pemblokir fail-open untuk tool yang tak terpetakan.
* D2-11 (Rendah) `plugin_extras.py:88,133,130,71` substitusi `$ARGUMENTS` lalu `$N` ulang; `$10`; `timeout=True`->1; hook > `MAX_HOOKS` dibuang diam; `SHELL_EMBED` per baris.
* D2-12 (Rendah) `plugin_store.py:264,381-384` kepemilikan skill/server hanya nama; update/remove bisa menimpa/menghapus skill pemilik bernama sama.

**auto_approve**
* D2-13 (Sedang-Tinggi, kepercayaan Sedang) `auto_approve.py:127`, `plugin_store.py:289-291` plugin terkurasi/manifes bernama sama dianggap "update" sah, tanpa pembanding sumber/origin; `approve(actor="system")` mengganti plugin pemilik (server, hook, skill).
* D2-14 (Rendah-Sedang) `auto_approve.py:123-146` gerbang diperiksa pada `staged` tetapi approve tak mengikat `info["hash"]==row["tree_hash"]`; `.staging/<name>` bersama bisa diganti di antaranya.
* D2-15 (Sedang-Rendah) `auto_approve.py:146-153` approve lalu `mark_auto_approved` tak atomik; item terpasang tak bertanda -> `revoke_all` tak melihatnya.
* D2-16 (Sedang) `auto_approve.py:239-243,256-259` cabang "changed" menghapus baris Catalog lalu sinkron berikutnya memasang ulang/menimpa ubahan pemilik (`catalog_import._same_origin:215`). (cabang mcp :245-251 sudah diketahui.)
* D2-17 (Sedang-Rendah) `auto_approve.py:217-224` `_same_server` tak membandingkan `trust`, `env_refs`, `auth`, `cwd`.
* D2-18 (Rendah-Sedang) `auto_approve.py:227-267` `revoke_all` tanpa penjaga konkurensi dan tanpa backup.
* D2-19 (Sedang-Rendah) `auto_approve.py:82-90` bila `_strip_secrets` melempar sesudah `VACUUM INTO`, salinan DB berisi tabel `secrets` tertinggal di `backups`; pruning memakai `sorted(glob)` sehingga yang terbaru bisa terhapus pada detik sama.
* D2-20 (Rendah) `auto_approve.py:171-176,101-112` baris `rejected` skill bersarang diproses -> bising, bukan celah.

**catalog_import / curated_catalog**
* D2-21 (Sedang-Rendah) `catalog_import.py:210-215` `_same_origin`: `None in (hash, None)` bernilai True; dua skill bernama sama beda subdir dianggap pembaruan.
* D2-22 (Sedang-Rendah) `catalog_import.py:183-200` `_approve_mcp`: `manifest_hash` tak memuat `id/repo/commit_sha/license`; `KeyError` tak tertangkap; urutan add_server/approved/connect/set_review_status bisa macet "already exists".
* D2-23 (Rendah) `catalog_import.py:241-271` `approve` tanpa kunci; TOCTOU `tree_hash` vs `stage`.
* D2-24 (Rendah) `catalog_import.py:113-119,142` baris `approved/rejected` dilaporkan "diantre"; folder cache parsial tak diperbaiki.
* D2-25 (Sedang-Rendah) `curated_catalog.py:150` `"license": ["MIT"]` -> `TypeError` (frozenset) merambat ke `reviewed_read_tools:433`/`load()` (hanya `OSError, CuratedError` ditangkap).
* D2-26 (Sedang-Rendah) `curated_catalog.py:329-330` `_url_host`: `https://good.com:x@evil.com/` -> host "good.com"; `_validate_mcp:100-105` tak menolak userinfo.
* D2-27 (Rendah) `curated_catalog.py:53,116-119` `_LAUNCHERS` tanpa `npx.exe`; pin dicek di argumen mana pun; `_FLOATING` false positive; baris 104 mati. Mitigasi: `mcp_pin`, G8.
* D2-28 (Rendah) `curated_catalog.py:287-289` `install_as` diterapkan ke semua skill bersarang.
* D2-29 (Rendah-Sedang) `curated_catalog.py:363-364` `_install_plugin` mengantre ulang `rejected`; `auto_approve.py:130` `plugin_store.reject(name)` menghapus proposal bernama sama dari sumber mana pun.
* D2-30 (Rendah) kuota harian `MAX_IMPORTS_PER_DAY=0` tak pernah aktif; `_imports_today` format waktu tak cocok; `MAX_QUEUED` dicek sekali; `reviewed_read_tools` tanpa cache; `plugin_store._conflicts` cabang `targets is None` mati.

**workflows**
* D2-31 (Sedang, kepercayaan Tinggi) `workflows.py:283-295` `render` tak meng-escape `</step_output>`; output langkah (mis. dari halaman web) bisa keluar dari blok data tak tepercaya; `{{input}}` serupa.
* D2-32 (Sedang) `workflows.py:270-276,216-222,233-240,342-344,365-366` jendela `approve/resume` saat driver belum `done()` -> run `running` tanpa driver, memakai slot `MAX_ACTIVE=2`.
* D2-33 (Sedang) `workflows.py:365-366,233-240,349` `resume` setelah `needs_approval` menjalankan ULANG instruksi langkah sebagai pesan baru -> efek samping ganda (mis. email).
* D2-34 (Rendah-Sedang) `workflows.py:345-347,375-377` hasil langkah macet `running` saat driver gagal; galat hanya nama kelas.
* D2-35 (Rendah) `workflows.py:305-307,243-257` `cancel` sebelum `_agent_runs` terdaftar tak menghentikan agent run.
* D2-36 (Rendah) `workflows.py:117-123,82-87` cek batas 50 + INSERT tanpa transaksi; referensi ke langkah `approval` lolos validasi padahal keluaran kosong.

**store/migrate**
* D2-37 (Sedang, kepercayaan Tinggi) `migrate.py:17,32-35` berkas migrasi yang tak cocok `_NAME` diabaikan diam-diam.
* D2-38 (Rendah-Sedang) `migrate.py:91-95,53-63` `applied` dibaca sebelum `BEGIN IMMEDIATE`; dua instance -> proses kedua crash.
* D2-39 (Rendah) `migrate.py:91` `SELECT ... schema_migrations` tak ditangkap (beda dengan `has_pending`).
* D2-40 (Rendah) `migrate.py:95` BOM UTF-8 -> syntax error; perlu `utf-8-sig`.

### D3: memori, prompt, quality gate, explicit limits (memory_extract, chat_file_memory, prompt_modules, explicit_limits, prompt_builder, quality_gate dibaca penuh; response_planner hanya 1540-1890; tidak ada yang dijalankan; ringkasan padat dari laporan)
Tidak dibaca: response_planner 1-1539 dan 1891-2476, citation_policy, source_policy (`parse_dates`), calculation_verifier, callback `repair` dan konsumen artifact/staged, tes.

**Bias bahasa / kaku-intensi**
* D3-01 (Sedang) `response_planner.py:1549-1552,1843-1844` pemicu Inggris ("beginner", "simple language") menghasilkan perintah "Use everyday Indonesian" tanpa cek bahasa pengguna.
* D3-02 (Sedang) `explicit_limits.py:140-145` "tidak boleh kurang dari 500 kata" terbaca `max_words=499` (lookbehind hanya "tidak "/"not " menempel); pola `min_words` hanya lewat rentang ("minimal 500 kata", "at least 300 words" tak dibaca).
* D3-03 (Sedang) `explicit_limits.py:106` `text.split(":",1)[0]` membuang batas setelah titik dua pertama (jam "10:30", "Catatan: maksimal 50 kata").
* D3-04 (Sedang) `explicit_limits.py:148-150,211-226` "5 kalimat"/"3 alternatif" di mana pun dianggap batas jawaban (terjemahkan 5 kalimat -> max_sentences=5); jawaban bullet dihitung 0 versi -> HARD palsu + repair sia-sia.
* D3-05 (Rendah-Sedang) `explicit_limits.py:171-173,86-90,165-168` hitung kalimat/kata menyimpang (desimal, daftar bernomor, `$...$`, CJK, `<artifact>` ikut terhitung).
* D3-06 (Sedang) `prompt_modules.py:33-50,99-103` kata kunci artifact: celah Inggris (compare, recipe, calculator, simulation, graph) dan false positive (`y =` di kode, "git status", "apple pie", "plot twist", SQL "create table"); dijalankan atas seluruh pesan tanpa `strip_code_payload`.
* D3-07 (Sedang) `response_planner.py:1623-1629,1584-1587,1799-1804,1767-1796` "gagal" -> debugging; "HTML dan CSS" -> comparison; "jadwal kereta" -> planning; "Compare X and Y"/"study plan" tak dikenali; kata kerja pembuatan hanya di awal kalimat; teks tanya parameter selalu Indonesia.
* D3-08 (Sedang) `response_planner.py:1694-1716,1860-1861` bahasa kode dari kata topik ("pemrograman" -> python, "konfigurasi" -> json) dan blok kode wajib walau tak diminta.
* D3-09 (Sedang, kepercayaan M) `response_planner.py:1734-1737` dua angka tahun + kata "tren/data" mewajibkan chart -> mendorong angka karangan.
* D3-10 (Rendah) `response_planner.py:1812-1814` "ahli/engineer" -> reading=expert ("Saya bukan ahli").
* D3-11 (Sedang) `response_planner.py:1565-1567,1836-1842` vs `prompt_builder.py:1140-1141` profil "exhaustive" dipicu "lengkap/step by step"; "Below 800 words is too short" vs "never quotas"; angka tak sinkron.
* D3-12 (Sedang) `quality_gate.py:127-131,597-612,712-716,739-750,687-710` `freshness_warning` HARD hanya kata Indonesia; catatan/templat gate selalu Indonesia untuk pengguna Inggris (kelas lain dari temuan uncertainty yang sudah diketahui).
* D3-13 (Rendah) `chat_file_memory.py:38-42` digest file dipaksa bahasa Indonesia.

**Bug / logika**
* D3-14 (Tinggi diajukan, kepercayaan M) `quality_gate.py:1122-1128` saat BLOCKED/diganti `clarify_question`, artifact dan `staged_item` dari draf yang ditolak tetap di-yield tanpa syarat. Konsumen akhir tak dibaca -> wajib verifikasi.
* D3-15 (Sedang-Tinggi) `prompt_builder.py:1489-1502` `_has_temporal_signal` substring: "now" cocok di "know/knowledge/snow" -> instruksi web_search + peringatan "may be outdated" palsu.
* D3-16 (Tinggi a / Sedang b) `prompt_modules.py:153-158` vs `response_planner.py:1857,1870-1871`, `prompt_builder.py:1733-1735`: (a) `ask_first` memerintahkan `ask_user_question` lalu berhenti, tanpa cek tool tersedia; (b) `visual_aid=="required"` memerintahkan diagram ASCII tanpa cek hint diagram (planner: Mermaid, jangan ulang ASCII).
* D3-17 (Sedang, M) `chat_file_memory.py:147-166`, `helpers.py:108` `open_file` tanpa batas `conversation_id`; ID file percakapan lain terbaca.
* D3-18 (Sedang, M) `chat_file_memory.py:79-82,112-123`, `prompt_builder.py:1847-1866,1828-1830` digest (LLM dari isi file tak tepercaya) dan nama file masuk prompt tiap giliran tanpa bingkai data, tanpa `redact_secrets` pada digest, nama file tak disanitasi baris; `account_preferences_text` tak diredaksi.
* D3-19 (Sedang, M) `chat_file_memory.py:45-48,159-160`, `prompt_builder.py:1861-1863` file non-inline (docx/xlsx, MIME ber-parameter, octet-stream): digest tak pernah dibuat, `open_file` menolak, prompt melarang minta unggah ulang.
* D3-20 (Rendah-Sedang) `memory_extract.py:28-36,131-140` satu butir >400 char atau 4 butir -> ValidationError ditelan -> semua hilang; pemotongan `[:MAX_PER_TURN]` kode mati.
* D3-21 (Rendah-Sedang) `memory_extract.py:76-78,96,99-102,114` dedup hanya jalur flush; `_words` `[a-z0-9]+` merusak non-ASCII; query tanpa batas.
* D3-22 (Rendah, M) `memory_extract.py:96` flush memotong dari ujung -> giliran terbaru hilang; `str(text)` konten multimodal.
* D3-23 (Sedang, M) `quality_gate.py:742-746,723-736` `_can_demote_to_partial` bergantung pada substring "kesehatan" dari checks planner dan `plan=None` -> dosis tak terdukung hanya ditandai.
* D3-24 (Sedang, M) `quality_gate.py:365-403,385,609` tanggal masa depan apa pun di jawaban memicu `quote_future_date` (HARD); `date_hint` diakui tak andal tetapi jadi dasar HARD.
* D3-25 (Rendah-Sedang, L) `quality_gate.py:1040-1047` repair hanya memeriksa `staged_operations`, bukan `action_tools`; `ToolEvidence()` direset sebelum pass kedua.
* D3-26 (Rendah) `quality_gate.py:115-120` `strip_unsourced_references` merusak `arr[0]` dan URL di blok kode.
* D3-27 (Rendah-Sedang, M-L) `prompt_builder.py:1375-1385` `None` -> "None"; role tool/system -> user; item riwayat terstruktur tanpa `text` dibuang.
* D3-28 (Rendah) `prompt_builder.py:2004-2010` `prompt_hash` dua makna (berubah tiap menit vs hash kebijakan statis).
* D3-29 (Rendah, M) `prompt_modules.py:124-125` modul `artifact.suggestions` hanya bila pesan kosong.
* D3-30 (Rendah) `prompt_builder.py:443` vs `1241` kontradiksi aturan CODE BLOCKS; `dynamic.replace(...)` no-op diam-diam; planner vs teks non-rich soal "flowchart".
* D3-31 (Rendah) `memory_extract.py:136-148`, `chat_file_memory.py:61-167` galat hanya nama kelas; digest gagal "belum tersedia" selamanya.
* D3-32 (Rendah, M) `quality_gate.py:625-645` `_REPAIR_HINTS` tanpa entri `uncertainty`, `citation_present`, `calculation`, `high_risk_condition_missing`, `contradiction`.
* D3-33 (Rendah) WIB dikunci (`prompt_builder.py:1341,1326`); `File type:` tak lewat `_file_data` (:1441-1444); `max(evidence.web_results, 8)` (`quality_gate.py:289`); `minggu` ganda (:508); `__all__` tanpa `tool_artifact_kinds`.

### D1: supervisor/* dan secret_store (15 berkas dibaca penuh; tidak ada yang dijalankan; ringkasan padat dari laporan)
Tidak dibaca: `supervisor/egress/egress_proxy.py`, `tool_net`, `executor`, `tool_runtime`, `skill_format`, `injection_scan`, `secret_patterns`, `store/db`, `store/audit`, `skills_store`, `routers/supervisor.py`, `judge_image/`, tes. Temuan bergantung pada berkas itu ditandai.

**Tinggi / Sedang-atas**
* D1-01 (Tinggi dampak Sedang, kepercayaan Tinggi) `skill_worker.py:225`, `store/skill_requests.py:74,16,37`: status `diproses` tak pernah diambil kembali; crash/`_terminate` saat pemeriksaan -> request macet dan nama tak bisa diajukan lagi.
* D1-02 (Sedang) `skill_worker.py:97,112,101,237`, `registry.py:389-391`: versi `kandidat` yatim memblokir pengajuan ulang isi identik ("same content is already version N").
* D1-03 (Sedang) `secret_store.py:205-218,175,185`, `judge_runner.py:110`, `host.py:42-49`: cache `secret_store` per proses basi di proses anak (None ter-cache, token baru tak terlihat; token dihapus tetap dipakai); `ALLOWED_ENV` tanpa `CLAUDE_CODE_OAUTH_TOKEN`.
* D1-04 (Tinggi bila model tertipu; kepercayaan Sedang, belum diuji) `judge_runner.py:137,144,160-161`, `fixer_runner.py:385`, `skill_worker.py:92,201`: token OAuth ada di env proses `claude`; Read/Grep bisa membaca `/proc/self/environ`; temuan penilai/fixer (`bugs_found`/`reasons`) diteruskan ke agent tanpa `secret_patterns`.
* D1-05 (Sedang) `tool_tests.py:210-212,149`, `gates.py:44`: uji independen bisa dipalsukan (kandidat mencetak `HASIL:` palsu lalu `os._exit`; exit code tak dicek; kandidat bisa membaca `cases.json`).
* D1-06 (Sedang) `skill_worker.py:138`, `fixer_runner.py:333-342,488`: `description` agent masuk slot "Tugas" tepercaya fixer; temuan penilai (bisa dipengaruhi kandidat) masuk prompt fixer.

**Sedang**
* D1-07 `egress.py:467` `TimeoutExpired` tak ditangkap -> request `gagal` permanen (pull image pertama >120 dtk).
* D1-08 `deps_build.py:358-359,386-387`, `pipeline.py:142` galat jaringan sementara -> dependensi `ditolak` permanen + kuota fixer terpakai; docstring pipeline.py:126 berjanji sebaliknya.
* D1-09 `pipeline.py:198-208`, `skill_worker.py:197` judge dijalankan ulang tiap retry bila uji independen `unavailable` (kuota 20/hari).
* D1-10 `registry.py:324`, `gates.py:31,32,35,36`, `secret_store.py:24` regex `$` tanpa `fullmatch` menerima newline akhir (host allowlist, nama tool, nama env); `gates.py:217` `name` non-str lolos.
* D1-11 `gates.py:332,42` AST gate mudah dilewati (`from os import system`, `import os as o`, `posix/nt/_winapi`, `asyncio.create_subprocess_*`, `builtins`); pembatas nyata hanya kontainer + penilai.
* D1-12 `fixer_runner.py:398-402`, `tool_tests.py:119` `_count_tests` menghitung regex `def test_` (termasuk di docstring); fixer bisa melemahkan tes.
* D1-13 `tool_store.py:57-60,42-45,70` `store_version/store_deps` tak atomik; folder parsial -> "already stored" selamanya dan `verify` gagal.
* D1-14 `registry.py:466`, `tool_store.py:94` rollback `withdraw` bisa mengaktifkan versi yang foldernya sudah di-GC.
* D1-15 `egress.py:459-463` (kepercayaan Rendah-Sedang) perbandingan mount proxy tak cocok di Docker Desktop Windows -> proxy dibuat ulang tiap panggilan.

**Rendah**
* D1-16 `egress.py:455-456`, `judge_runner.py:119-121` jaringan `works-judge-internal` tak diverifikasi `--internal`.
* D1-17 `egress.py:409` `PROXY_IMAGE = "python:3.12-slim"` tag mengambang.
* D1-18 `deps_build.py:296,327,375-378` normalisasi nama/versi tak sesuai PEP 503/440 -> penolakan keliru.
* D1-19 `deps_build.py:326,323,331` bom zip METADATA wheel tanpa batas ukuran; tepat 1 dist-info; header berlipat ke `deps.lock`.
* D1-20 `gates.py:154-161,225` `unsafe_relative` tak menangkap `C:foo`, ADS, nama reserved.
* D1-21 `gates.py:223,456-460` `entry` di-`format` ke perintah shell berkutip (validasi lemah; tanpa eskalasi).
* D1-22 `gates.py:46` `SENSITIVE_PATHS` entri Windows `C:\\Users` mati.
* D1-23 `gates.py:347` salah positif izin berlebih untuk tool berbasis SDK.
* D1-24 `manifest.py:241,243,265`, `fixer_runner.py:425`, `limits.py:295-296` `diff/validate_fix` crash pada manifest bentuk salah; kuota tak tercatat; pesan menyesatkan.
* D1-25 `limits.py:227-228` `retry_after` mengembalikan waktu lampau.
* D1-26 `judge_runner.py:217/247`, `pipeline.py:189`, `skill_worker.py:291`, `limits.py:260/294` lock tak dibagi antar instance/proses; check lalu record (TOCTOU) -> batas 20/hari bisa terlampaui.
* D1-27 `judge_runner.py:101-103,187-196` vonis `lolos` tetap lulus walau `bugs_found` tak kosong.
* D1-28 `fixer_runner.py:378` `cp ... 2>/dev/null` menelan galat.
* D1-29 `skill_worker.py:148-149` `rmtree(candidate)` sebelum `copytree`.
* D1-30 `registry.py:409,408-412` `MAX_TESTS=50` hampir habis (~49) dan `record_test` baca-ubah-tulis tanpa transaksi.
* D1-31 `host.py:50,65,5-7` `child_env` daftar-tolak `WORKS_*` (hanya `WORKS_API_TOKEN`); `WORKS_LIVE_TOKEN`, `WORKS_LIVE_HOST_SECRET`, `WORKS_RPC_NONCE`, `WORKS_SECRET_ENV` diteruskan, bertentangan dengan docstring.
* D1-32 `host.py:158` spawn dibatalkan -> anak yatim.
* D1-33 `tool_tests.py:151,217-222` `result == expected` abaikan tipe; 1 lulus + 9 skipped tetap lulus.
* D1-34 `gates.py:352-371,393,9`, `deps_build.py:247` kode mati/drift (`parse_lock`, `STAGE` duplikat).
* D1-35 `tool_store.py:97-98` `gc_versions` menghitung walau `rmtree(ignore_errors)` gagal.
* D1-36 `judge_runner.py:283` (kepercayaan Rendah) `copytree(symlinks=False)` mengikuti symlink pasca-gerbang.
* D1-37 `secret_store.py:118-123` race kunci master antar-proses (sangat jarang).
* D1-38 `judge_runner.py:117-118` pemeriksaan pengerasan substring (`--memory-swap`, `ALL`).
* D1-39 `deps_build.py:253` `DENIED_PACKAGES` tak lengkap.
* Luar lingkup (perlu verifikasi): `store/skill_requests.py:53` `copytree` default mengikuti symlink agent (gerbang symlink `gates.py:94` tak pernah melihatnya).

## 1c. Matriks kemampuan lain (butir 3.2, `audit_backend_probe_capabilities.py`; dua kali jalan identik)

Temuan: untuk baca URL, memori, skill, subagen, jadwal, kirim, browser, kode, dan MCP malas, tool yang ditawarkan bergantung pada **bendera kemampuan**, bukan kata di pesan (nilai per frasa konsisten; `kode` dan `mcp_malas` mati pada instalasi baru karena konfigurasi, bukan frasa). Satu-satunya gerbang berbasis pesan untuk tool adalah tool render (`tool_artifact_kinds`) dan paksaan `define_calculation`. Plan/goal/Auto: `plan_mode` hanya `is_active/filter_tools/blocked` (keadaan, tanpa penyimpulan); router tidak punya pemicu mode. Konsekuensi: kekakuan untuk kemampuan ini ada di teks prompt dan deskripsi tool ("hanya bila ..."), lihat inventaris 3.3.

```
# Probe kemampuan lain (Fase 21, butir 3.2)

## Bendera kemampuan dan tool render per frasa (instalasi baru)

Bendera dihitung dari `capabilities.gather(pesan)`; tool render dari `prompt_modules.tool_artifact_kinds` (satu-satunya gerbang berbasis pesan untuk tool).

- baca_url: bendera local_tools nilai_per_frasa=[True, True, True] konsisten=True render_tool_dipicu_pesan=[[], [], []]
- memori: bendera memory_tools nilai_per_frasa=[True, True, True] konsisten=True render_tool_dipicu_pesan=[[], [], []]
- skill: bendera skill_tools nilai_per_frasa=[True, True] konsisten=True render_tool_dipicu_pesan=[[], []]
- subagen: bendera delegate_tool nilai_per_frasa=[True, True] konsisten=True render_tool_dipicu_pesan=[[], []]
- jadwal: bendera schedule nilai_per_frasa=[True, True, True] konsisten=True render_tool_dipicu_pesan=[[], [], []]
- kirim: bendera send nilai_per_frasa=[True, True] konsisten=True render_tool_dipicu_pesan=[[], []]
- browser: bendera browser_manage nilai_per_frasa=[True, True] konsisten=True render_tool_dipicu_pesan=[[], []]
- kode: bendera execute_code nilai_per_frasa=[False, False] konsisten=True render_tool_dipicu_pesan=[[], []]
- mcp_malas: bendera mcp_tool nilai_per_frasa=[False, False] konsisten=True render_tool_dipicu_pesan=[[], []]

## Plan/goal/Auto: adakah penyimpulan dari pesan?

- API publik plan_mode: ['Any', 'Iterable', 'Optional', 'blocked', 'filter_tools', 'is_active']
- 'rencanakan dulu tanpa mengubah apa pun': task_kind=TEXT intent=GENERAL_KNOWLEDGE (router tidak memiliki pemicu mode)
- "let's plan before you touch any file": task_kind=TEXT intent=GENERAL_KNOWLEDGE (router tidak memiliki pemicu mode)
- 'kerjakan otomatis tanpa tanya': task_kind=TEXT intent=GENERAL_KNOWLEDGE (router tidak memiliki pemicu mode)
- 'selesaikan sampai tujuan tercapai': task_kind=TEXT intent=GENERAL_KNOWLEDGE (router tidak memiliki pemicu mode)
```

## 3.3 Inventaris frasa pembatas "hanya bila / only when / explicitly" (butir 3.3; status MUNGKIN: keluaran subagen Explore, nomor baris bertanda ~ perkiraan)

### 3.3.1 prompt_builder.py, prompt_modules.py, capabilities.py (subagen; ±60 entri unik, tidak dikelompokkan)
Catatan lapis: ada teks legacy (`BASE_SYSTEM_PROMPT`, `DYNAMIC_SYSTEM_INSTRUCTION`) dan `_rich_static_policy()` (`prompt_builder.py:1115-1243`) yang menimpa sebagian entri pada mode rich (`depth_policy_enabled()`). Entri **[DITIMPA rich]** tetap hidup pada jalur rollback (`depth_policy` mati). Tidak dibaca: sebagian `prompt_builder.py` (1-95, 170-240, 410-494, 530-556, 612-640, 1260-1470, 1480-1535, 1700-1715, 1770-1850, 1870-2012 hanya dipindai grep), `prompt_modules.py:60-95`, semua `tools_*.py` (lihat 3.3.2).

| file:line | kemampuan yang dibatasi | nilai | catatan |
|---|---|---|---|
| prompt_builder.py:102,123,385 | data aplikasi/file/Works "hanya bila relevan" | WAJAR | privasi, pemicu relevansi |
| prompt_builder.py:105 | "Never invent reminders, tasks, ..." | WAJAR | anti-halusinasi |
| prompt_builder.py:128 | file jadi sumber utama bila diminta analisis | WAJAR | pemicu positif |
| prompt_builder.py:142 | bahasa jawaban "unless user explicitly requests another" | WAJAR | |
| prompt_builder.py:163,401-402 | arsitektur internal AI hanya bila ditanya | WAJAR | |
| prompt_builder.py:255 | latihan/kuis "HANYA kalau relevan" | TERLALU KAKU (ringan) | kuis tidak berisiko |
| prompt_builder.py:266 | "Jangan menawarkan hal yang sudah tersedia sebagai tombol UI (versi sederhana, contoh, diagram, terjemahan)" | TERLALU KAKU | model jarang menyebut kemampuan yang ada |
| prompt_builder.py:33 (blok 33) | penutup/saran lanjutan dilarang untuk jawaban dengan artifact | TERLALU KAKU (ringan) | |
| prompt_builder.py:281 | struktur granular "HANYA kalau dua hal sejenis" | TERLALU KAKU (ringan) | |
| prompt_builder.py:~286 | file tanpa instruksi: "JANGAN langsung meringkas penuh", wajib SUGGESTIONS | WAJAR | |
| prompt_builder.py:298,313,335,342,346,354-356,362,366-376 | kedalaman, singkat, kesimpulan, simulasi, klarifikasi maks 1, web_search otomatis, refuse, calculate wajib | WAJAR | sebagian justru melonggarkan |
| prompt_builder.py:390-392 | artifact document hanya untuk permintaan berkas/portabilitas/edit berulang; "panjang teks saja bukan pemicu" | TERLALU KAKU (sedang) | |
| prompt_builder.py:393 | tabel/diagram/chart/callout "only when form communicates better" | TERLALU KAKU (ringan) | [DITIMPA rich] 1155 |
| prompt_builder.py:411,416,425,438-439,496,503,513 | label fence, klaim eksekusi, kunci palsu, highlight, ASCII | WAJAR | format/kejujuran |
| prompt_builder.py:566-571 | Mermaid "only when user explicitly asks for diagram/mermaid"; "flowchart/alur" bukan pemicu | **TERLALU KAKU** | [DITIMPA rich] 1165 |
| prompt_builder.py:574-575,597,599 | grafik teks nilai-waktu ke tabel; gelombang; Venn | WAJAR | domain/format |
| prompt_builder.py:601-603 | grafik teks "only when explicitly ASCII/text/terminal chart" | TERLALU KAKU (ringan) | |
| prompt_builder.py:648-649 | blok `<artifact>` "HANYA kalau konten benar-benar cocok" | TERLALU KAKU (sedang) | [DITIMPA rich] 1178 |
| prompt_builder.py:656,659,~700,702-704,760,~745,~790,~812,846,~880,893,909,924,~935,1061-1071,1107-1108 | jumlah artifact, carousel, tabel interaktif, panel, skrip CDN, ACTION via tool saja, SUGGESTIONS khusus, URL jangan mengarang, options-card, skema chart/tool, callout | WAJAR | batas bentuk/keamanan/skema |
| prompt_builder.py:719-731 | DIAGRAM "HANYA bila ada pemicu eksplisit (a)(b)(c)"; "'flowchart'/'alur' saja BUKAN pemicu" | **TERLALU KAKU** | paling eksplisit; [DITIMPA rich] 1194 |
| prompt_builder.py:736 | document: "Panjang teks SAJA tidak pernah pemicu" | TERLALU KAKU (ringan) | |
| prompt_builder.py:808 | FEATURED-CARD "HANYA kalau minta SATU rekomendasi definitif" | TERLALU KAKU | [DITIMPA rich] 1201 |
| prompt_builder.py:863 | CHART "HANYA kalau minta VISUALISASI berdiri sendiri" | TERLALU KAKU | [DITIMPA rich] 1202 |
| prompt_builder.py:~900 | QUIZ pemicu hanya permintaan | TERLALU KAKU | [DITIMPA rich] 1206 |
| prompt_builder.py:1027-1033 | ask_user_question "WAJIB PAKAI TOOL bila pengguna minta ditanya dulu ..." | TERLALU KAKU | [DITIMPA rich] 1223 (clarify_policy) |
| prompt_builder.py:1085-1090 | ask_user_question tidak diulang kecuali ambiguitas baru, maks 2 | WAJAR | rich: maks 1 putaran (1237) |
| prompt_builder.py:1137-1139,1182,1188,1223-1227,1730,1738-1740 | teks rich: brevity, artifact, suggestions, ask_first, tanpa artifact untuk satu kalimat | WAJAR | |
| prompt_builder.py:1549-1550 | "Do not introduce personal application data ... unless user explicitly asks" | **TERLALU KAKU (sedang)** | bertentangan dengan :102 (relevansi) |
| prompt_builder.py:1578,1585-1588,1651-1654,1674-1679,1862 | web_search tanpa diminta, sitasi, penanda gambar, open_file | WAJAR | |
| prompt_builder.py:1623-1641 | `include_images=true` "ONLY when user asks to see ..." + daftar "Do NOT" | TERLALU KAKU (ringan) | |
| prompt_modules.py:5,32-48 | modul artifact hanya bila `artifact_hint` atau regex kata kunci; tipe tanpa pemicu dibuang dari prompt | TERLALU KAKU (struktural) | model tidak tahu tipe itu ada |
| prompt_modules.py:51,52 | `_EXPLICIT_VISUAL_RE`, `_CODE_SIGNAL_RE` | TERLALU KAKU (ringan) | atau visual_aid/code_example |
| prompt_modules.py:100-103 | tool render hanya untuk tipe terpicu plan/permintaan | TERLALU KAKU (sedang) | gerbang tool render |
| prompt_modules.py:121-127,~150-175 | suggestions, ask_first | WAJAR | |
| capabilities.py:49,50,52,105,116-117,123,137-139 | coding_agent/execute_code/plugins digerbangi sakelar; incognito tanpa kemampuan | WAJAR | |
| capabilities.py:46 | `todo/schedule/send` selalu aktif | (tidak dibatasi) | perlindungan send di `tools_send.py` |

Kesimpulan subagen: (1) pola paling kaku = "HANYA bila ada pemicu eksplisit" untuk artifact non-destruktif (DIAGRAM, FEATURED-CARD, CHART, QUIZ); rich sudah melonggarkan, legacy tetap hidup pada rollback. (2) Regex `prompt_modules.py:32-48` adalah pembatas tersembunyi: usulkan satu baris katalog ringkas tipe artifact sebagai modul inti. (3) `:1549-1550` perlu diganti ke "bila relevan". (4) Aturan tawaran/penutup (`:266`, `:33`) membuat model jarang menyebut kemampuan yang ada. (5) Pertahankan versi rich ask_user_question; hapus teks legacy bila rollback tak diperlukan. (6) Pertahankan pembatas anti-karangan (URL/kunci/sitasi), ACTION via tool, data Works, execute_code/coding_agent/plugins. (7) Ubah "HANYA bila ... minta" menjadi "bila bentuk isi cocok, atau diminta"; jangan melarang "flowchart/alur" sebagai pemicu diagram. (8) Tak ada frasa "kecuali/unless/tanpa diminta" yang melarang tool destruktif di tiga berkas ini.

### 3.3.2 response_planner.py (teks instruksi untuk model) dan deskripsi tool (subagen; ±55 entri, duplikat dikelompokkan)
Temuan struktural: **tidak ada deskripsi tool yang berbunyi "hanya bila pengguna menyebut nama/kata kunci X"**. Pembatas tool berupa "SELALU butuh persetujuan" (kartu), "hanya untuk melihat", atau batas sempit. Kekakuan terbesar ada pada **kebijakan klarifikasi** (`ask_user_question` + `clarify_policy` planner) dan penutup jawaban. Tidak dibaca penuh: `response_planner.py` 400-960 (hanya grep), 1250-1490, 1570-1780, 2360-2476; regex `_RICH_DIRECT_RE`, `_RICH_CREATE_RE`, `_RICH_CODE_ONLY_RE` tidak dibuka; `tools_local.py:285-1330` hanya grep; deskripsi browser dinamis ada di `browser_control.py` (di luar daftar); `tools_schedule/reminders/send/execute_code/coding_agent/vault` hanya deskripsi; `calc_tool`, `artifact_tools`, `tool_registry`, `skills_store`, `subagents`, `mcp_manager` hanya deskripsi/grep.

| file:line | kemampuan | nilai | catatan |
|---|---|---|---|
| response_planner.py:1873 | `clarify == "never"`: "Do not call ask_user_question or block on a clarification" | **TERLALU KAKU** | `_rich_clarify_policy` "never" bila ask_round>0, jawaban brief/casual, `_RICH_DIRECT_RE`, `_RICH_CREATE_RE`/`_RICH_CODE_ONLY_RE`; model dilarang bertanya walau ambigu |
| response_planner.py:1875 | `answer_then_offer`: "Answer fully now; do not call ask_user_question" | **TERLALU KAKU** | default bila `_rich_missing_parameters` kosong; daftar parameter wajib = regex sempit (CV, itinerary, program latihan, kode proyek, esai/makalah/surat) |
| response_planner.py:1798-1806 | `ask_first` hanya bila `_rich_missing_parameters` ada | **TERLALU KAKU** | kapan boleh bertanya ditentukan kata kunci topik |
| response_planner.py:1988-1993 | "Stop after the answer. Do not end with an offer or a question ... Ask a question only when you cannot answer without the user's input" | TERLALU KAKU (sebagian) | menekan klarifikasi sah; cabang non-v2 lebih ringan |
| response_planner.py:1832-1833,1869,1870-1871,1877,283-288,1805-1806/1875,1081-1084/1102-1103,1175-1178,1865,2104/2140,2098,2357,1840-1841 | tanya ulang soal sumber, satu ronde, ketersediaan tool, "tunggu", data hilang, chip tawaran, brief tanpa diagram, visual hanya bila lebih jelas, maks 2 tipe artifact, web_search (otomatis untuk `current_required`), URL/DOI tidak dikarang, dokumen tidak dipicu panjang, tidak mengisi/ mengulang | WAJAR | |
| response_planner.py:218-244,372,972-974,2247,2257,2312,2238-2243,2285-2286 | ~12 entri "never/do not": chain-of-thought, mengarang, kredensial, angka `calculate`; larangan eksplisit medis/fisik | WAJAR | keselamatan/kebenaran |
| tools_ask_user_question.py:9-14 | "ambiguitas NYATA ... BUKAN sesuatu yang bisa diselesaikan dari permintaan, konteks, atau asumsi wajar" | **TERLALU KAKU** | ambang tinggi + "asumsi wajar" mendorong menebak; bersama planner membuat klarifikasi sangat jarang |
| tools_ask_user_question.py:82-87 | `input_type` "Isi HANYA kalau ... TIDAK bisa direduksi jadi beberapa opsi" | TERLALU KAKU (ringan) | memaksa pilihan ganda |
| tools_ask_user_question.py:12-13,46-48 | tool dipanggil sendirian; rank tanpa "Lainnya" | WAJAR | teknis |
| tools_capabilities.py:22-26 | "Pakai ini saat pengguna bertanya apa yang bisa kamu kerjakan ... Hanya untuk melihat" | TERLALU KAKU (ringan) | model berguna memeriksa sendiri saat buntu/butuh tahu tool-skill |
| tools_todo.py:31 | "Jangan dipakai untuk pertanyaan sederhana" (ambang 3 langkah) | WAJAR (heuristik ringan) | |
| artifact_tools.py:37,40 | diagram Mermaid untuk struktur besar/bercabang; carousel minimal 3 langkah | WAJAR (diagram sedikit sempit) | |
| tools_local.py:235-236 | `text_to_speech` "hanya bila pengguna meminta teks DIBACAKAN atau dibuatkan audio" | WAJAR | berbiaya; pemicu cukup luas |
| tools_web_search.py:29,31-33,56-62,114 | web_search pemicu luas; bukan untuk agenda Works; `include_images` hanya bila diminta/entitas visual; jangan menyimpulkan tidak ada dari hasil kosong | WAJAR (include_images agak sempit) | |
| tools_local.py:118,131-133,149-151,177,186,264-268,222-225,81-106,207-210,678,859,285 | write/edit/apply_patch/run_shell butuh kartu; secrets; move_files rencana satu kali; web_extract tanpa data pribadi; "data tidak tepercaya"; "Jangan coba lagi tanpa diminta" setelah penolakan; tool lokal bila ada folder | WAJAR | kartu = mekanisme izin yang sah |
| tools_memory.py:46,79-81,62,25-27 | memory_save (tanpa rahasia/instruksi dari web, maks 5), about_me_update hanya fakta yang dinyatakan pengguna (maks 3), session_search, memory_search "panggil di awal bila relevan" | WAJAR | memory_search mendorong pemakaian; `memory_save` pasif (tak ada pemicu menyimpan) |
| tools_skills.py:56-58,93-97,107,119-122,182-187,137-140; skills_store.py:599-600 | propose/create/delete/run_skill_script/find_skill, use_skill berdasar kecocokan tugas | WAJAR | persetujuan/sandbox |
| tools_schedule.py:33-35 | pause/resume/run_now/delete menunggu persetujuan; tool ini tidak membuat atau mengubah jadwal | WAJAR | catatan cakupan: model tak bisa membuat jadwal lewat tool ini |
| tools_reminders.py:22-26,56-58,77-80,109-111 | pengingat, delete hanya pada permintaan jelas | WAJAR | |
| tools_send.py:41-44 | maks 5/tugas, file_path bila pengguna minta berkas yang ada | WAJAR | efek luar |
| tools_execute_code.py:83-87; tools_coding_agent.py:44-51; tools_browser.py:28-31; tools_vault.py:25,31-33; tools_plan.py:40-42,168; tools_subagent_profiles.py:23-27; tools_plugins.py:14; tools_calculator.py:33-35,167; calc_tool.py:116-118,436-484; subagents.py:42,196,219-224,282; mcp_manager.py:295,562-573; skills_store.py:10,218; artifact_tools.py:159; tool_registry.py:77 | sandbox/kartu, Plan, usulan profil (maks 3), calculate wajib, loop guard, delegate, MCP malas (tool_search -> tool_describe -> dispatch_action tidak menunggu kata kunci), format | WAJAR | |

Kesimpulan subagen: (1) pola paling kaku = penekanan pertanyaan klarifikasi (deskripsi `ask_user_question` + `clarify_policy` never/answer_then_offer); default "jawab dulu", tanya hanya untuk regex topik sempit. (2) Longgarkan deskripsi: "Tanyakan bila ada beberapa tafsir yang hasilnya berbeda nyata atau data wajib hilang dan menebak berisiko"; ganti "BUKAN ... asumsi wajar" dengan "boleh berasumsi hanya bila biaya salah rendah". (3) Planner: ubah larangan keras `never`/`answer_then_offer` menjadi "utamakan jawaban penuh; boleh bertanya bila ambiguitas material"; larangan total hanya untuk `ask_round>0` atau setelah skip/cancel. (4) Bedakan tawaran basa-basi (dilarang) dari pertanyaan klarifikasi (boleh) pada penutup v2. (5) `capabilities`: izinkan pemakaian mandiri saat buntu. (6) Heuristik ukuran `todo_write`, `render_diagram` boleh dibiarkan. (7) Tool berisiko (kartu) jangan dilonggarkan. (8) Mekanisme MCP malas tidak perlu diubah.

### 3.3.3 Gabungan: nilai akhir inventaris
Dari ±115 entri unik: **TERLALU KAKU** ±22 (artifact non-destruktif: DIAGRAM/FEATURED-CARD/CHART/QUIZ/document pada teks legacy, regex modul artifact, gerbang tool render, `prompt_builder.py:1549-1550` data pribadi, tawaran/penutup, dan terutama kebijakan klarifikasi `ask_user_question`/`clarify_policy`), **WAJAR** sisanya (aksi destruktif/berefek luar/privasi/anti-halusinasi/format). Dua sumber saling menguatkan pada klarifikasi: `tools_ask_user_question.py:9-14` dan `response_planner.py:1873-1875`.

### E (lapisan bolong): kompresi, berkas/ekspor, keamanan (18 berkas dibaca penuh; ringkasan padat dari laporan subagen, status MUNGKIN sampai diverifikasi; hasil verifikasi Tinggi di audit-backend-verifikasi.md)
Tidak dibaca penuh: `schemas.py`, `main.py`, `store/db.py`, `secret_store.py`, `gemini_client.py`, `stream_response.py`, `shell_output.py`; tidak dibuka: `calculation_verifier`, `source_reconciliation`, `quality_gate`, `conversation_summary`, `rollout`, `tools_local`, `store/maintenance`. Dicek dan bukan cacat: `blob_path` mencegah traversal untuk `storage_path`; `conversation_id` jalur gambar dari DB; `upload_ai_generated_audio` dipakai (`tools_local.py:1295`).

* E-01 (Tinggi diajukan; dijalankan penemu) `file_extraction.py:98-101` `normalize_status`: `alias in text` untuk alias CONFIRMED >3 huruf -> "tidak jelas", "unconfirmed", "tidak valid", "sulit terbaca", "belum terkonfirmasi", "kurang pasti" menjadi `confirmed`; gerbang `uncertain_used` (:268) dan `source_missing` tidak aktif.
* E-02 (Sedang) `file_extraction.py:211` `_equation_operands` memakai `parts[:-1]`: "Total = 100 + 200" menghasilkan `[]`; dipakai juga `quality_gate.py:468`.
* E-03 (Rendah-Sedang) `file_extraction.py:116` `_column` substring ("Analisis" cocok "isi").
* E-04 (Rendah-Sedang) `file_extraction.py:121-128` `_number_of`: `(1.000)` menjadi +1000; minus Unicode dan CR/DR tak ditangani.
* E-05 (Rendah) `file_extraction.py:46,276,290` regex konteks tanpa batas kata; perbandingan angka kecil false positive.
* E-06 (Tinggi diajukan; dijalankan penemu) `secret_redaction.py:37-39` `_FIELD_VALUE_RE` butuh `nama\s*[:=]` langsung: `{"password": "Sup3rSecret!x", "api_key": "abcd1234efgh5678"}` keluar utuh; `Authorization: Basic ...` utuh (nilai "Basic" <8 karakter).
* E-07 (Sedang) `secret_redaction.py:26-32` vs `secret_patterns.py:22`: `gsk_` (Groq) dan `github_pat_` tak disamarkan.
* E-08 (Sedang-Rendah) `secret_redaction.py:22-24` kunci privat terpotong (tanpa END) bocor; `[\s\S]*?` kuadratik (4000 BEGIN = 1,55 dtk).
* E-09 (Sedang) `secret_patterns.py:25` gerbang impor melewatkan rahasia berbentuk JSON `"password": "..."`.
* E-10 (Sedang) `secret_patterns.py:16,75-87`: `denied_ref_reason('env:FILE_URI_SIGNING_SECRET')` -> None; `resolve_env` (`secret_store.py:230-236`) menyuntikkan `os.getenv` apa pun ke server pihak ketiga.
* E-11 (Sedang) `file_uri_tokens.py:64-88` HMAC hanya atas URI (tanpa pengguna/percakapan/kedaluwarsa); mode `compat` bawaan menerima URI polos; `_enforced()` diabaikan bila secret kosong (:81).
* E-12 (Sedang, kepercayaan sedang) `routers/files.py:23-29` hanya segmen pertama diperiksa: `ai-generated/../shell-output/<id>.txt` mungkin lolos (klien `--path-as-is`); `get_file` tak memeriksa `status/expires_at`.
* E-13 (Sedang) `chat_files.py:9-12,83-84,119`, `routers/files.py:39,46-47`, `main.py:278`, `storage_utils.py:75`: kuota 50 MB tak pernah dibebaskan, `expires_at` tak dipakai, 410 tak pernah terjadi, gambar incognito dibersihkan hanya saat start.
* E-14 (Rendah-Sedang) `chat_files.py:108-112` file dibaca penuh sebelum cek ukuran.
* E-15 (Rendah) `chat_files.py:76-80,123-145`, `storage_utils.py:57-58,71-72` blob parsial yatim; TOCTOU kuota.
* E-16 (Rendah) `chat_files.py:103-104`, `routers/files.py:58` `name`/`mime_type` klien tanpa validasi (dibatasi CSP sandbox + nosniff).
* E-17 (Sedang-Rendah) `schemas.py:360-361`, `routers/tts.py:24-30` `/api/tts` tanpa batas panjang teks; audio kosong -> 200.
* E-18 (Sedang-Rendah) `routers/exports.py:54`, `document_export.py:89-99` DOCX tanpa isolasi/timeout/semaphore.
* E-19 (Rendah-Sedang) `table_export.py:19-29`, `schemas.py:372-373` `IllegalCharacterError` -> 502; sel >32.767 karakter; nama sheet berkutip.
* E-20 (Rendah) `document_export.py:46-52` `_starts_with_heading` hanya `# `.
* E-21 (Rendah saat ini) `tool_compress.py:31,77-97,136` baris berawalan `\d+%` dibuang sebagai progres (199 baris data -> 1); mode `on` belum bisa dipilih.
* E-22 (Rendah) `tool_compression.py:64-67` mode `off` tetap `db.row` per panggilan tool; `shadow` menambah `deepcopy`+`json.dumps` sinkron.
* E-23 (Rendah) `compaction.py:45-75` bobot string/list dihitung tetapi hanya `dict` dipangkas.
* E-24 (Rendah) `file_extraction.py:379-382` `except Exception: break` tanpa log; tunggu serial N×90 dtk.
* E-25 (Rendah) `pdf_isolation.py:27-30,102` bergantung `sys.executable`/env sempit.
* E-26 (Rendah) `injection_scan.py:23-24` tanpa NFKC/zero-width; pola per baris ("ignore previous\ninstructions" lolos).

| berkas | baris | dibaca | temuan |
|---|---|---|---|
| context_manager.py | 84 | penuh | 0 |
| compaction.py | 136 | penuh | 1 |
| tool_compress.py | 215 | penuh | 1 |
| tool_compression.py | 130 | penuh | 1 |
| file_extraction.py | 393 | penuh | 6 |
| chat_files.py | 168 | penuh | 4 |
| document_export.py / table_export.py / storage_utils.py | 99/33/92 | penuh | 1/1/1 |
| routers/files.py / exports.py / tts.py | 58/93/36 | penuh | 2/1/1 |
| pdf_isolation.py / pdf_worker.py | 129/31 | penuh | 1/0 |
| file_uri_tokens.py | 88 | penuh | 1 |
| secret_redaction.py / secret_patterns.py / injection_scan.py | 124/97/24 | penuh | 3/2/1 |

### G (lapisan bolong): store, routers HTTP, main (25 berkas dibaca penuh; nomor baris dicocokkan penemu dengan grep; ringkasan padat dari laporan; status MUNGKIN kecuali G-01)
Tidak dibaca penuh: `store/schema.sql` (1-140), `store/migrations/*.sql` (grep), sebagian `account_memory`, `pending_tool_calls`, `resume_response`, `stream_response`, `chat_files`, `storage_utils`; tidak dibaca: `rollback.py`, `run_manager.py`, `routers/supervisor.py`, `routers/admin.py`, `schemas.py` (selain `ActionResponseRequest`), `action_decisions.py`, `tools_reminders.apply_operation`, `agent_memory.py`, `store/search.py`, `store/tasks.py`.

* G-01 (Tinggi diajukan -> TERKONFIRMASI jalur, Sedang bersyarat) `routers/backups.py:43-47` backup manual hanya `.zip`; `store/recovery.py:59` hanya mencari `works-*.db`; `store/retention.py:29,128-130` satu antrean `backups_keep` (default 10) menurut mtime. Bila 10 backup terbaru berupa ZIP, semua `.db` (pra-migrasi, before-restore) dipangkas; saat `works.db` rusak pemulihan melapor "tidak ada backup sehat" padahal ZIP sehat ada.
* G-02 (Sedang) `store/rpc.py:151,232,149`, `pending_tool_calls.py:196-200`, `resume_response.py:282-285`: lease checkpoint ask_user 300 dtk tanpa heartbeat; lanjutan >5 menit -> `finalize` `stale` -> "answer could not be saved"; kirim ulang menjalankan tool dua kali (terkait AB-02-01).
* G-03 (Sedang) `store/maintenance.py:31-32,43-46`, `store/db.py:181-184`: `_strip_secrets` menelan semua `OperationalError`; salinan dengan tabel `secrets` bisa lolos ke ZIP/backup; kegagalan `VACUUM` meninggalkan berkas berisi rahasia (terkait D2-19).
* G-04 (Sedang) `store/maintenance.py:147,152,153`, `routers/backups.py:102,104`: `restore_database` menimpa DB lalu `migrate` lalu pulihkan rahasia dari memori; `migrate` gagal -> rahasia lenyap; hanya `RestoreError` yang ditangkap, lainnya 500 tanpa audit.
* G-05 (Sedang) `store/bundle.py:76,84,86-87,93-96`: `restore_bundle` menimpa DB dan mengosongkan `files/` sebelum ekstraksi pasti selesai; tanpa batas ukuran/ruang/zip-bomb.
* G-06 (Sedang) `store/db.py:230-240`: `COMMIT` di klausa `else` tanpa penjaga; kegagalan COMMIT meninggalkan transaksi terbuka, semua `BEGIN IMMEDIATE` berikutnya gagal sampai restart.
* G-07 (Sedang) `routers/chat_actions.py:161-167`: pesan ringkasan tanpa `parent_id`/tanpa memajukan daun -> akar yatim di mode pohon; `sibling_count` palsu.
* G-08 (Sedang) `store/chat_data.py:118-121`, `routers/conversations.py:215-218,90-94`: `delete_messages_from` menghapus lintas cabang menurut waktu, mengosongkan daun aktif, tanpa cek run `generating`; `delete_all` tak menghentikan run.
* G-09 (Sedang-Rendah) `upload_limits.py:124` vs `chat_pipeline/files.py:121-131`: upload tanpa nama file melewati validasi batas tetapi tetap diproses.
* G-10 (Sedang-Rendah) `store/retention.py:102` `rmtree(Path(row["folder"]).parent)` tanpa verifikasi wadah.
* G-11 (Rendah-Sedang) `store/maintenance.py:123`, `store/recovery.py:45` URI `file:...?mode=ro` tanpa escape (`#`, `?`, `%`; nama pengguna Windows "Ali#1").
* G-12 (Sedang-Rendah) `main.py:337-371,278-291` shutdown/startup tanpa isolasi per langkah -> proses anak yatim / start gagal.
* G-13 (Rendah-Sedang) `store/db.py:173` vs `store/retention.py:125`, `store/recovery.py:30`, `routers/backups.py:24`: folder backup berbeda bila `WORKS_DB_PATH` di luar `data_dir`.
* G-14 (Rendah-Sedang) `routers/recovery.py:25-31`, `store/recovery.py:109-132` dua `restore_latest` bersamaan menghilangkan rahasia salvage; rename setengah jalan.
* G-15 (Rendah) `store/app_settings.py:14-22,44,50-58` `outside_access_enabled` gagal-terbuka bila baris rusak; tipe tak divalidasi.
* G-16 (Rendah-Sedang) `store/checkpoints.py:65,117-123,132-151,166,171-178` race blob dedup vs sweep/prune.
* G-17 (Rendah) `routers/backups.py:48,104`, `approvals.py:56,66,109-110`, `retention.py:39-43` `audit.record` setelah aksi tak dijaga -> sukses nyata terlapor 500.
* G-18 (Rendah-Sedang) `routers/chat_actions.py:66-69,77-130,112-117,161` aksi tak atomik; KeyError tanpa `id`; `null` eksplisit menimpa judul.
* G-19 (Rendah) `store/chat_data.py:140-148`, `routers/conversations.py:247-254` checkpoint `running` kedaluwarsa tak bisa dibuang.
* G-20 (Rendah) `store/audit.py:28` JSON dipotong di tengah; `json.dumps` bisa melempar.
* G-21 (Rendah) `store/db.py:279-289` parameter `or_replace` mati (berbahaya dengan FK CASCADE).
* G-22 (Rendah) `store/db.py:133,157-163,99-114` `VEC_LOADED` memakai `id(conn)`; `decode_row` mendekode teks "123"/"true" menjadi int/bool.
* G-23 (Rendah) `local_access.py:49` scope non-http lolos; `request_context.py:22,70` `^...$`+`match` (laten).
* G-24 (Rendah) drift: `upload_limits.py:30` (30 vs 60), `main.py:526-541` impor ganda, `routers/backups.py:59` audit "denied" untuk penghapusan, startup sinkron menunda `/health`, `main.py:318-322` hasil `run_coroutine_threadsafe` dibuang.
* G-25 (Rendah) `account_memory.py:353-370` `set` menghitung versi di luar transaksi; `store/retention.py:58-63` baca-ubah-tulis tanpa transaksi.

| berkas | baris | dibaca | temuan |
|---|---|---|---|
| store/db.py | 289 | penuh | G-06, G-21, G-22 |
| store/rpc.py | 265 | penuh | G-02 |
| store/retention.py | 179 | penuh | G-01, G-10, G-13, G-25 |
| store/maintenance.py | 157 | penuh | G-03, G-04, G-11 |
| store/recovery.py | 135 | penuh | G-01, G-11, G-14 |
| store/bundle.py / chat_data.py / app_settings.py / audit.py / checkpoints.py | 98/190/65/71/179 | penuh | G-05 / G-08,19 / G-15 / G-20 / G-16 |
| routers/conversations, chat_actions, chat_resume, approvals, secrets, backups, retention, recovery, checkpoints, search_memory | 296/169/62/111/104/118/43/33/37/74 | penuh | G-08 / G-07,18 / 0 / G-17 / 0 / G-01,04,13,17,24 / G-17 / G-14 / 0 / 0 |
| memory_routes, local_access, upload_limits, request_context, main | 108/84/296/116/541 | penuh | G-25 / G-23 / G-09,24 / G-23 / G-12,24 |

Verifikasi saya atas G-01: `create_backup` hanya menulis `.zip` (`routers/backups.py:43-47`), `healthy_backups` hanya `glob("works-*.db")` (`store/recovery.py:59`), `prune_backups` menghitung `.db` dan `.zip` dalam satu antrean `backups_keep` (default 10, `retention.py:26-31,123-135`), pra-migrasi `.db` dibuat di `store/db.py:176`. TERKONFIRMASI jalur kode; terjadi bila >=10 backup terbaru adalah ZIP lalu `works.db` rusak. Keparahan akhir: Sedang (Tinggi bila pemilik rutin membuat ZIP manual dan DB rusak; ada preseden DB rusak pada proyek ini).

## 5. Usulan "mode belajar agresif" (butir 3.1; usulan desain, bukan perubahan kode)

Dasar bukti: probe `audit_backend_probe_learning.py` (§1b) dan verifikasi penelusuran awal (`audit-backend-verifikasi.md`). Sakelar tunggal pemilik: `learning_mode` = `off` / `standar` (perilaku sekarang) / `agresif`. Setiap butir di bawah hanya aktif pada `agresif` dan tunduk pada invarian I1-I11 (di bawah tabel).

| # | Perubahan | Berkas | Efek yang diharapkan | Risiko | Invarian terkait |
|---|---|---|---|---|---|
| A0 | **Prasyarat:** tandai provenance pesan (`origin`: `owner` / `channel_untrusted` / `tool`), kanal tak tepercaya dikeluarkan dari semua jalur belajar dan preferensi | `channels.py`, `stream_response.py`, `learning.py`, `learning_habits.py`, `account_memory.py`, `tools_memory.py` | menutup AB-07-01 | perubahan skema pesan (migrasi baru) | I1 |
| A1 | Review ringan juga untuk giliran tanpa tool, dipicu sinyal preferensi/identitas/proyek ("aku kerja sebagai", "panggil aku", "lebih suka") atau tiap N giliran | `learning.py` (`detect_trigger`, `review_after_turn`) | obrolan biasa mulai dipelajari (probe: 0 panggilan sekarang) | biaya model, memori berderau | I2 I3 I4 I8 I9 |
| A2 | Review/ekstraksi/ringkasan juga di jalur resume (setelah kartu/ask_user): satu fungsi `after_turn()` dipakai stream dan resume | `resume_response.py:321-350`, `stream_response.py:799-816` | menutup AB-07-03 | duplikasi bila dua jalur memanggil | I2 I3 |
| A3 | Ekstraksi per giliran (C) dinyalakan tetapi sebagai tugas latar (tidak di-await), toleran terhadap butir tak valid (butir valid disimpan, sisanya dibuang), digabung dengan A1 menjadi satu panggilan model per giliran | `memory_extract.py`, `stream_response.py:811-813` | tidak memperlambat penutupan stream; AB-07-09 | dua jalur menulis memori yang sama | I4 I5 I9 |
| A4 | Habit review memproses antrean batch demi batch; `last_at` maju hanya setelah batch berhasil dan dinilai | `learning_habits.py:67,113-118` | pesan >40 tidak hilang; `parsed=None` tidak membuang pesan | siklus panjang saat antrean besar | I8 |
| A5 | Dedup semantik: kemiripan embedding/Jaccard terhadap memori aktif; bila mirip, naikkan `importance`/`use_count` atau usulkan penggabungan lewat kurator (persetujuan), bukan menumpuk | `learning.py:262`, `agent_memory.py:114-117`, `memory_curator.py` | menghentikan penumpukan parafrase (probe) | penggabungan keliru | I7 |
| A6 | Recall memakai pesan sekarang + ringkasan/2 giliran terakhir + `importance`; stale diberi bobot lebih rendah; embedding lintas bahasa | `agent_memory.py:272-349`, `capabilities.py:135` | "lanjutkan yang tadi" dan pesan Inggris terhadap memori Indonesia menemukan memori (probe: 0) | injeksi isi memori lebih sering; anggaran prompt | I5, bingkai data tak tepercaya |
| A7 | Panduan di prompt sistem: kapan memanggil `memory_save` (preferensi stabil, fakta proyek yang dinyatakan pengguna sendiri) dan `propose_skill`; tetap batas 5/tugas | `prompt_builder.py`, `prompt_modules.py` | model aktif menyimpan; AB-07-11 | menyimpan terlalu banyak | I1 I5 I8 |
| A8 | Pemicu akhir sesi/idle: ringkas percakapan lalu satu review penutup | `learning_habits.py`, `main.py` loop idle | menutup celah "tidak ada pemicu akhir sesi" | beban saat idle | I2 I3 I8 |
| A9 | Satukan model belajar: ekstraksi, ringkasan, digest, review, habit memakai peran `light` lewat `provider_router` (bukan nama model hardcode) | `memory_extract.py:22`, `conversation_summary.py:29`, `chat_file_memory.py:32-33`, `learning.py:38` | satu titik konfigurasi; fallback ikut registry | perubahan kualitas ringkasan | - |
| A10 | Kuota hanya terpakai setelah panggilan model sukses; kegagalan dihitung dan terlihat di Usage | `learning_quota.py`, `learning.py:237` | tidak ada kuota hilang karena model gagal (probe) | - | I8 |
| A11 | Tab "Belajar" menampilkan dipelajari/ditolak/menunggu beserta alasan penolakan (injeksi, duplikat, rahasia, kanal tak tepercaya) | router memori + UI | pemilik bisa mengaudit agresivitas | UI (14b) | I7 |

### Invarian yang wajib tetap
* **I1** Teks kanal tak tepercaya (webhook, email, scheduler, hasil tool) tidak pernah menjadi fakta/preferensi pengguna (C-F2 TERKONFIRMASI; A0 adalah prasyarat).
* **I2** Incognito dan side chat tidak belajar sama sekali.
* **I3** Percakapan yang membaca browser pribadi (`browser_control.is_private`) tidak dipelajari; galat membaca bendera = pribadi.
* **I4** Redaksi rahasia di setiap jalur tulis; daftar pola diperbaiki dulu (AB E-06, E-07).
* **I5** Injection scan di setiap jalur tulis memori, termasuk `memory_save` dan ekstraksi C yang belum memilikinya; isi memori tetap data tak tepercaya saat diingat.
* **I6** Skill tidak pernah aktif tanpa gerbang supervisor + judge + persetujuan pemilik; batas harian skill-request berlaku juga untuk review latar (C-F14).
* **I7** Audit setiap memori yang dipelajari; snapshot kurator dapat dipulihkan; preferensi bisa di-undo.
* **I8** Kuota dan batas per giliran (memori maks 2-3, skill maks 1) tetap; mode agresif tidak menaikkan batas tanpa keputusan pemilik.
* **I9** Plan mode memblokir tulis memori/skill; subagen, workflow, dan run latar tidak memicu belajar (menunggu AB-06-01).
* **I10** Pemilik dapat melihat dan menghapus semua yang dipelajari.
* **I11** Tidak ada data baru yang dikirim ke penyedia selain yang sudah dikirim jalur belajar sekarang (pesan pemilik yang disamarkan, tanpa isi tool).

Urutan implementasi: A0 -> A9, A10 -> A2, A3, A4 -> A1, A5, A6 -> A7, A8, A11. Sakelar `agresif` tidak boleh dinyalakan sebelum A0 dan perbaikan AB-06-01 beres.

### H (sapuan terakhir): executor, tool_runtime, tool_net, run_manager, rollback, remote_access, google_oauth, routers/admin, routers/supervisor, process_manager (11 berkas dibaca penuh, nomor baris dicocokkan dengan `wc -l`; ringkasan padat dari laporan; status MUNGKIN kecuali yang saya verifikasi)
Tidak dibaca: `supervisor/egress/egress_proxy.py` (grep tak menemukan penyaringan IP privat: DNS rebinding ke alamat privat/metadata belum diverifikasi), `routers/tasks.py:57` (`int(last_event_id)` tanpa guard, sepintas), `webhooks`, `local_access`, `store/remote`, `mcp_manager/oauth/secrets/import`, `skill_worker`, `pipeline`, `registry`, `store/audit|mcp|skill_requests`. Judul laporan menyebut 42; yang benar 44 temuan.

* H-01 (diajukan Tinggi; saya baca ulang: **diturunkan ke Sedang**) `executor.py:93-127`: setelah timeout, `_kill_tree` di Windows memakai `taskkill /T /F` (tree kill) sehingga risiko rendah pada aplikasi Windows; di POSIX hanya `process.kill()` dan `communicate()` tanpa timeout (`executor.py:126`) bisa menggantung bila cucu memegang pipe; di Windows hanya bila `taskkill` gagal (galat ditelan).
* H-02 (Sedang) `executor.py:122,127-128` keluaran dibuffer penuh sebelum `_cap` (RAM, hingga 600 dtk).
* H-03 (Sedang) `executor.py:71` `_cap` menyimpan kepala, membuang ekor: baris `HASIL:` harness terpotong -> `tool_runtime.py:277-280` `tool_failed` padahal sukses.
* H-04 (Rendah) `executor.py:271` exit 125 dianggap "Docker is not running". H-05 (Sedang) `executor.py:259-261` `docker kill` tak dijaga (melanggar kontrak). H-06 (Rendah) `executor.py:195-197` `hardening_problems` memindai string gabungan (gagal terbuka). H-07 (Rendah) `executor.py:107,89` `writable` diabaikan HostExecutor; `$LASTEXITCODE` basi. H-08 (Rendah) `executor.py:56-59` `clamp_timeout` meloloskan NaN. H-09 (Rendah) `executor.py:138` vs `tool_net.py:256` awalan jaringan ganda.
* H-10 (Sedang) `tool_runtime.py:280,287,146-158` teks galat dan `manifest.description` buatan agent kembali ke model tanpa `untrusted.mark` (hanya jalur sukses :292). H-11 (Rendah) TOCTOU hash vs `copytree` (`tool_runtime.py:241-268`). H-12 (Sedang) `tool_runtime.py:136,260-271` `run()` bisa melempar walau berjanji tidak. H-13 (Rendah) `tool_runtime.py:298` args non-dict menjadi `{}`.
* H-14 (Sedang) `tool_net.py:257,277,279,314` `HOST_RE` berakhiran `$`: "metadata.google.internal\n" lolos blokir `.internal`. H-15 (Sedang) `tool_net.py:309-317` jaringan/proxy bocor bila `docker` timeout sebelum flag dipasang; tak ada reaper `works-tool-*` saat start. H-16 (Sedang) `tool_net.py:341-347,326-328` `close()` tak aman terhadap exception; `__exit__` bisa membuang hasil tool yang sukses. H-17 (Rendah) `tool_net.py:307-308` race buat jaringan egress.
* H-18 (Sedang) `run_manager.py:153-157,213` batch event hilang bila flush DB gagal. H-19 (Sedang) `run_manager.py:289`, `store/tasks.py:55` replay terpotong 5000 event tanpa tanda. H-20 (Rendah) `run_manager.py:184-187` `TimeoutError` provider dilabeli `budget_exceeded`.
* H-21 (Sedang) `rollback.py:336-338,344,446,392-420` `grant_once` meniadakan pencabutan izin folder; `diff_for` tanpa pemeriksaan izin. H-22 (Sedang) `rollback.py:477` `audit.record` tak dijaga setelah berkas diubah. H-23 (Rendah) `rollback.py:468-470` scratch `.works-tmp` menimpa berkas pengguna. H-24 (Sedang) `rollback.py:456`, `store/checkpoints.py:43` blob tak diverifikasi hash sebelum menimpa berkas pengguna. H-25 (Rendah) `rollback.py:439,358,363` `unchanged` dihitung `restored`; `list_turns` berat.
* H-26 (Rendah) `remote_access.py:38,66` daftar putih `^...$` + `match`. H-27 (Rendah) `remote_access.py:98` XFF entri terakhir menentukan kunci pembatas. H-28 (Rendah) `remote_access.py:214` kunci pairing global memungkinkan DoS dari anggota tailnet.
* H-29 (Sedang) `google_oauth.py:426-429,478,488,456` callback hanya menangkap `GoogleOAuthError`; galat lain memutus koneksi tanpa halaman. H-30 (Sedang) `google_oauth.py:390,443-444` `HTTPServer` satu thread diblokir koneksi diam. H-31 (Rendah-Sedang) `google_oauth.py:504-511,535-537` race refresh vs reconnect/disconnect. H-32 (Rendah) `google_oauth.py:512,371-372,368-370` validasi respons.
* H-33 (Rendah-Sedang) `admin.py:131-134,68-71,217-218` status diubah sebelum audit. H-34 (Sedang) `admin.py:186-190` rahasia per-server yatim bila hapus gagal di tengah. H-35 (Rendah-Sedang) `admin.py:211-215` thread OAuth menelan kegagalan. H-36 (Rendah) `admin.py:209,40,43,154-155,171-172` validasi/konsistensi.
* H-37 (Sedang) `supervisor.py:112-116` `reject_skill` tak atomik, `RegistryError` tak ditangkap. H-38 (Sedang) `supervisor.py:211-214,217-233` nilai env tool yatim tak bisa dihapus; set/clear tanpa audit. H-39 (Sedang) `supervisor.py:149` kartu persetujuan tool hanya dari 50 permintaan terbaru. H-40 (Sedang) `supervisor.py:180-182`, `tool_store.py:57-58` kandidat tak bisa disetujui ulang setelah `activate` gagal. H-41 (Rendah) `supervisor.py:65-66,105,188,140` pemetaan galat & komentar usang.
* H-42 (Sedang) `process_manager.py:140-152,216` induk selesai tetapi cucu menahan pipe -> status "running" tersangkut, kuota `KIND_LIMITS` terpakai; POSIX tanpa tree kill. H-43 (Rendah) `process_manager.py:157,358-360,84-89` race `CloseHandle` ganda; ctypes tanpa `argtypes`. H-44 (Rendah-Sedang) `process_manager.py:316-321` hitungan `reap_orphans` salah; daftar PID dihapus walau kill gagal.

| berkas | baris | dibaca | temuan |
|---|---|---|---|
| executor.py | 283 | penuh | H-01..09 |
| tool_runtime.py | 299 | penuh | H-10..13 |
| tool_net.py | 113 | penuh | H-14..17 |
| run_manager.py | 298 | penuh | H-18..20 |
| rollback.py | 180 | penuh | H-21..25 |
| remote_access.py | 293 | penuh | H-26..28 |
| google_oauth.py | 246 | penuh | H-29..32 |
| routers/admin.py / supervisor.py | 245/234 | penuh | H-33..36 / H-37..41 |
| process_manager.py | 387 | penuh | H-42..44 |
| routers/remote.py | 86 | penuh | 0 |

**Cek panjang berkas (saya jalankan `wc -l`): `rollback.py` 180, `tool_net.py` 113, `google_oauth.py` 246 baris, padahal laporan mengutip `rollback.py:336-477`, `tool_net.py:256-347`, `google_oauth.py:368-537`. Lokasi H-14..H-17, H-21..H-25, dan H-29..H-32 SALAH/tak cocok dengan berkas nyata; temuan itu berstatus MUNGKIN (lokasi tak cocok, jangan dipakai sebagai bukti) sampai dicek ulang.** Berkas lain (executor 283, tool_runtime 299, run_manager 298, remote_access 293, admin 245, supervisor 234, process_manager 387) cocok dengan batas.
