# Kode galat

Dokumen ini mencatat `code` stabil yang dikirim backend. UI (L2.7, `describeError`) memetakan tiap kode ke teks dan tindakan; kode tidak boleh diganti nama tanpa mengubah UI. Teks `message` berbahasa Inggris dan bukan kontrak.

Ada empat tempat `code` muncul:

1. **Frame SSE galat stream** (`error`, protokol 2: `response_error`): `{"type": "error", "message", "code"}`, HTTP 200 (stream sudah terbuka).
2. **Frame SSE `task_status`** dari Run Manager: `{"type": "task_status", "status", "code", "message"}` untuk giliran yang tidak selesai normal.
3. **Respons HTTP galat**: `{"detail": {"code", "message"}}` (`api_errors.py`). `HTTPException` lama bertipe teks dibungkus menjadi `http_<status>`; galat validasi FastAPI (422) menjadi `validation_error` dengan daftar `errors`.
4. **Hasil tool / aktivitas**: `{"error": "<kode>", "message"}` dan `error_code` pada item aktivitas.

## 1. Frame galat stream (`error` / `response_error`)

Dipetakan oleh `providers/errors.py::error_frame_code` (status "belum ada penyedia siap" didahulukan). Stream utama (`/api/chat/stream`) dan lanjutan jawaban kartu (`/api/chat/ask-user-response`) memakai pemetaan yang sama.

| Kode | Kapan muncul | Boleh diulang otomatis | Contoh |
|---|---|---|---|
| `provider_unconfigured` | Belum ada penyedia aktif yang siap (berkunci atau lokal loopback) | tidak | `{"type":"error","code":"provider_unconfigured",...}` |
| `provider_rejected` | Provider menolak kunci (401, 403 terkait kunci, atau 400 "api key") | tidak | |
| `provider_permission_denied` | Provider menolak akses layanan/proyek/wilayah (403 non-kunci, atau 400 lokasi tidak didukung) | tidak | |
| `model_not_found` | Model tidak ditemukan atau tidak tersedia untuk kunci/endpoint ini (404 / `model_not_found`) | tidak | |
| `provider_bad_request` | Permintaan/parameter ditolak provider (400 non-kunci) | tidak | |
| `rate_limited` | Provider 429 / kuota habis (`ProviderError.kind == "quota"`, `resource_exhausted`) | ya (setelah jeda) | `{"type":"error","code":"rate_limited","message":"Sorry, ... Reason: the provider rate limit or daily quota was reached."}` |
| `provider_unavailable` | Provider membalas status 5xx | ya | |
| `network` | Jaringan putus / `TimeoutError` / `ConnectionError` / galat transien tanpa status | ya | |
| `unknown` | Sisa galat tak dikenali | ya (sekali) | |
| *kode `HTTPException` jalur chat* | Penolakan sebelum/di tengah stream, kode dari `detail.code`, mis. `image_generation_unavailable`; tanpa kode: `http_<status>` | tergantung | `{"type":"error","code":"image_generation_unavailable",...}` |
| `engine_owner_only`, `engine_attachments_unsupported` | Percakapan bermesin CLI: giliran bukan dari pemilik, atau membawa lampiran (ditolak sebelum disimpan) | tidak | |
| `engine_disabled`, `not_installed`, `version_too_old`, `not_signed_in`, `quota_exhausted`, `busy`, `provider_error`, dan kode kerangka `cli_engine` lain | Mesin CLI mati, tidak dikenal, atau gagal; percakapan tidak dipindah ke loop Works | tergantung | `{"type":"error","code":"engine_disabled",...}` |

Catatan: `TimeoutError` di frame galat stream tetap `network` (kode itu dipakai UI `answer-retry.ts`). Kode `timeout` khusus untuk `task_status` (bagian 2).

## 2. Frame `task_status` (Run Manager)

| `status` | `code` | Kapan muncul | Contoh |
|---|---|---|---|
| `budget_exceeded` | `budget_exceeded` | Tugas melewati batas waktu (`max_seconds`); jawaban parsial yang tersimpan diberi Stop `timeout` | `{"type":"task_status","status":"budget_exceeded","code":"budget_exceeded","message":"The task hit its time limit."}` |
| `failed` | `timeout` | `TimeoutError` dari dalam stream (mis. provider), bukan anggaran waktu tugas | `{"status":"failed","code":"timeout",...}` |
| `failed` | `rate_limited` / `provider_unavailable` / `provider_rejected` / `provider_unconfigured` / `network` / `unknown` | Pengecualian lain dari stream; dipetakan seperti bagian 1 | `{"status":"failed","code":"rate_limited",...}` |
| `interrupted` | `interrupted` | Aplikasi mati saat tugas jalan (pembatalan shutdown), atau pemutaran ulang tugas lama setelah restart | `{"status":"interrupted","code":"interrupted","message":"The task was interrupted."}` |
| `cancelled` | `cancelled` | Pengguna menekan Stop | `{"status":"cancelled","code":"cancelled",...}` |

Anggaran token per tugas (Pengaturan) saat ini **tidak** punya frame berkode: loop tool berhenti dan menambahkan catatan teks `The token limit for this task was reached...` ke jawaban (`gemini_client.TOKEN_BUDGET_NOTICE`). Pada Explain, kasus itu sudah berkode `budget_exceeded` (HTTP 429).

## 3. Respons HTTP `{"detail": {"code", "message"}}`

Kode di bawah dikumpulkan dengan pencarian pola `api_error(status, "kode"`, `_json(status, "kode"`, `ExplainError(status, "kode"` dan `"code": "kode"` di `services/agent` (bukan tes). Kolom Berkas hanya menunjuk satu tempat pemakaian; HTTP `—` berarti status diatur di tempat lain / variabel. Kode lain yang mungkin terlewat tetap sampai ke klien sebagai `http_<status>`.

Kode khusus Explain: `explain_timeout` (504), `explain_model_failed`/`explain_invalid_output` (502), `explain_limit_reached` (409), `budget_exceeded` (429). Kode lanjutan jawaban kartu: `invalid_answer` (422), `pending_branch_changed` (409), `pending_question_unavailable` (503), `pending_resume_generation_unavailable`, `resume_in_progress` (409), `tree_disabled` (409). Kode aturan dari kartu izin (26.2, `approval_rule_card.py`, `routers/approvals.py`): `rule_pattern_rejected`, `rule_not_allowed`, `rule_pattern_mismatch` (400), `approval_not_found` (404), `approval_expired`, `approval_args_changed`, `approval_already_answered` (409).

| Kode | HTTP | Berkas |
|---|---|---|
| `activity_empty` | 400 | `routers/activity.py` |
| `archive_conflict` | — | `routers/conversations.py` |
| `backup_not_found` | 404 | `routers/backups.py` |
| `bad_source` | 400 | `routers/skill_sources.py` |
| `body_too_large` | 413 | `remote_access.py` dkk. |
| `budget_exceeded` | 429 | `explain_notes.py` dkk. |
| `builtin_provider` | — | `routers/providers.py` |
| `cancelled` | — | `run_manager.py` |
| `catalog_feed_folder_invalid` | 400 | `routers/catalog.py` |
| `catalog_item_not_found` | 404 | `routers/catalog.py` |
| `catalog_quota` | 429 | `routers/agent_import.py` dkk. |
| `catalog_sync_running` | 409 | `routers/catalog.py` |
| `chapter_not_found` | 404 | `routers/conversations.py` |
| `checkpoint_not_found` | — | `routers/checkpoints.py` |
| `component_missing` | 409 | `routers/whatsapp.py` |
| `confirm_required` | — | `routers/backups.py` dkk. |
| `conversation_archived` | — | `conversations.py` |
| `conversation_busy` | 409 | `routers/chat_stream.py` dkk. |
| `conversation_not_found` | 404 | `routers/conversations.py` dkk. |
| `conversation_or_message_not_found` | — | `routers/side_chat.py` |
| `db_corrupt` | — | `main.py` |
| `db_disk_full` | — | `store/db.py` |
| `db_newer` | — | `main.py` |
| `db_update_failed` | — | `store/db.py` |
| `default_profile_in_use` | 409 | `routers/subagents.py` |
| `deleted_skill_not_found` | 404 | `routers/skills.py` |
| `device_not_found` | 404 | `routers/remote.py` |
| `device_token_required` | 401 | `remote_access.py` |
| `env_variable_not_declared` | 404 | `routers/supervisor.py` |
| `envelope_changed` | 409 | `routers/schedule.py` |
| `explain_invalid_output` | 502 | `explain_notes.py` |
| `explain_limit_reached` | 409 | `explain_notes.py` |
| `explain_model_failed` | 502 | `explain_notes.py` |
| `explain_note_not_found` | 404 | `explain_notes.py` dkk. |
| `explain_timeout` | 504 | `routers/conversations.py` |
| `export_failed` | 502 | `routers/exports.py` |
| `extension_token_not_found` | 404 | `routers/browser.py` |
| `favicon_not_found` | — | `routers/favicon.py` |
| `file_expired` | — | `routers/files.py` |
| `file_not_found` | 404 | `routers/files.py` |
| `folder_not_found` | 404 | `routers/admin.py` |
| `fork_path_too_long` | — | `conversations.py` |
| `git_no_folder` | 400 | `routers/conversations.py` |
| `git_worktree_invalid` | 400 | `routers/conversations.py` |
| `hook_not_found` | — | `routers/hooks.py` dkk. |
| `image_generation_unavailable` | — | `chat_pipeline/stream_response.py` |
| `internal_error` | — | `google_oauth.py` |
| `interrupted` | — | `run_manager.py` |
| `invalid_anchor` | 422 | `routers/side_chat.py` |
| `invalid_answer` | — | `chat_pipeline/resume_response.py` |
| `invalid_body` | 400 | `remote_access.py` |
| `invalid_branch_target` | — | `chat_pipeline/stream_response.py` dkk. |
| `invalid_chapter` | 422 | `routers/conversations.py` |
| `invalid_checkpoints` | — | `routers/checkpoints.py` |
| `invalid_domain` | — | `routers/favicon.py` |
| `invalid_due_at` | 422 | `routers/reminders.py` |
| `invalid_envelope` | 400 | `routers/schedule.py` |
| `invalid_hook_token` | — | `routers/hooks.py` |
| `invalid_quote` | 422 | `explain_notes.py` |
| `invalid_retention` | — | `routers/retention.py` |
| `invalid_rule` | — | `routers/approvals.py` |
| `invalid_secret_name` | 400 | `routers/secrets.py` |
| `invalid_setting` | 422 | `routers/ui_settings.py` |
| `invalid_settings` | — | `routers/approvals.py` |
| `invalid_side_chat` | 422 | `routers/side_chat.py` |
| `link_not_allowed` | — | `catalog_import.py` |
| `mcp_env_not_found` | 404 | `routers/admin.py` |
| `mcp_not_approved` | 409 | `routers/admin.py` |
| `mcp_not_oauth` | 400 | `routers/admin.py` |
| `mcp_oauth_waiting` | 409 | `routers/admin.py` |
| `mcp_secret_cleanup_failed` | 500 | `routers/admin.py` |
| `mcp_server_exists` | 409 | `routers/admin.py` |
| `mcp_server_not_found` | 404 | `routers/admin.py` |
| `memory_not_found` | 404 | `routers/search_memory.py` |
| `message_not_found` | 404 | `explain_notes.py` dkk. |
| `method_not_allowed` | 405 | `remote_access.py` |
| `mode_set_on_bot` | 409 | `routers/work_mode.py` |
| `name_invalid` | — | `catalog_import.py` |
| `needs_approval` | — | `subagents.py` |
| `no_approvable_action` | 400 | `routers/chat_actions.py` |
| `no_backup` | — | `routers/recovery.py` |
| `not_available_remotely` | 403 | `remote_access.py` |
| `not_damaged` | — | `routers/recovery.py` |
| `not_startable` | 400 | `routers/providers.py` |
| `not_found` | 404 | `remote_access.py` dkk. |
| `not_running` | 409 | `routers/agent_runs.py` |
| `output_not_found` | — | `routers/shell_output.py` |
| `pairing_failed` | 401 | `remote_access.py` |
| `pending_branch_changed` | — | `chat_pipeline/resume_response.py` |
| `pending_question_not_found` | 404 | `routers/conversations.py` |
| `pending_question_unavailable` | — | `chat_pipeline/resume_response.py` dkk. |
| `pending_resume_generation_unavailable` | — | `chat_pipeline/resume_response.py` |
| `pending_running` | — | `routers/conversations.py` |
| `pipeline_incomplete` | 409 | `routers/supervisor.py` |
| `plugin_not_installed` | 404 | `routers/plugins.py` |
| `plugin_proposal_not_found` | 404 | `routers/plugins.py` |
| `profile_not_found` | 404 | `routers/subagents.py` |
| `queue_full` | — | `catalog_import.py` |
| `quote_not_in_message` | 422 | `explain_notes.py` |
| `rate_limited` | 429 | `remote_access.py` dkk. |
| `read_and_outbound` | — | `subagents.py` |
| `reminder_failed` | 400 | `routers/reminders.py` |
| `reminder_not_found` | — | `routers/reminders.py` |
| `remote_disabled` | 409,503 | `remote_access.py` dkk. |
| `resume_in_progress` | — | `chat_pipeline/resume_response.py` |
| `rule_not_found` | — | `routers/approvals.py` |
| `run_active` | 409 | `routers/agent_runs.py` |
| `run_not_found` | 404 | `routers/agent_runs.py` dkk. |
| `run_not_running` | 409 | `routers/schedule.py` dkk. |
| `scan_failed` | 409 | `routers/skill_sources.py` |
| `secret_not_stored` | 404 | `routers/secrets.py` |
| `side_chat_busy` | 409 | `routers/chat_stream.py` dkk. |
| `side_chat_not_found` | 404 | `routers/side_chat.py` dkk. |
| `side_chat_unsupported` | — | `chat_pipeline/stream_response.py` |
| `skill_env_not_found` | 404 | `routers/skills.py` |
| `skill_not_found` | 404 | `routers/skills.py` |
| `skill_proposal_not_found` | 404 | `routers/skills.py` dkk. |
| `skill_requirements_unmet` | — | `subagents.py` |
| `skill_unavailable` | — | `subagents.py` |
| `source_not_found` | 404 | `routers/skill_sources.py` |
| `task_not_found` | 404 | `routers/schedule.py` dkk. |
| `task_not_running` | 409 | `routers/tasks.py` |
| `task_still_running` | 409 | `routers/schedule.py` |
| `tasks_running` | — | `routers/backups.py` |
| `telegram_id_not_found` | 404 | `routers/telegram.py` |
| `text_required` | 400 | `routers/tts.py` |
| `timeout` | — | `run_manager.py` |
| `title_required` | 400 | `routers/reminders.py` |
| `token_required` | 409 | `routers/mcp_serve.py` |
| `too_many_attempts` | 429 | `remote_access.py` dkk. |
| `too_many_side_chats` | 409 | `routers/side_chat.py` |
| `tool_candidate_not_found` | 404 | `routers/supervisor.py` |
| `tool_unavailable` | — | `subagents.py` |
| `tree_disabled` | — | `chat_pipeline/stream_response.py` dkk. |
| `tree_incognito_unsupported` | — | `chat_pipeline/stream_response.py` |
| `tts_failed` | 502 | `routers/tts.py` |
| `ui_not_available` | 404 | `remote_access.py` |
| `unknown_model` | — | `routers/conversations.py` |
| `validation_error` | — | `api_errors.py` |
| `vault_not_found` | 404 | `routers/vault.py` |
| `work_folder_invalid` | 400 | `routers/conversations.py` |
| `workflow_not_found` | — | `routers/workflows.py` |
| `worktree_unavailable` | 409 | `routers/agent_runs.py` |

Kode umum bawaan `api_errors.py`: `http_<status>` (galat teks lama), `validation_error` (422).

## 4. Hasil tool dan aktivitas

| Kode | Kapan muncul | Tempat |
|---|---|---|
| `approval_expired` | Kartu izin kedaluwarsa, tool tidak dijalankan | hasil tool (`tools_local._approval_expired`), `error_code` aktivitas |
| `execution_uncertain` | Eksekusi tool izin sudah ditandai mulai (write-ahead 11.2zc) tetapi hasilnya tidak tersimpan; jangan dijalankan ulang otomatis | hasil tool (`resume_response.py`), `error_code` aktivitas |
| `blocked_by_hook` | Hook menolak panggilan tool | hasil tool (`chat_pipeline/helpers.py`) |
| `main_chat_busy_folder` | Side chat mencoba tool tulis/shell saat main chat aktif di folder kerja sama (`KS-4`) | hasil tool (`tools_local.py`, `chat_pipeline/helpers.py`) |
| `exit_nonzero` | Perintah shell keluar dengan kode ≠ 0 | `error_code` aktivitas (`tool_activity.py`) |
| `error_code` pesan | Pesan asisten parsial yang tersimpan: `http_error`, nama kelas pengecualian (mis. `ProviderError`), terpotong 60 karakter | `usage.error_code` |
