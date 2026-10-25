"""Phase 266a: pagar pengaman pemecahan main.py — daftar rute, kontrak OpenAPI per operasi, dan urutan middleware tidak boleh berubah.

Bila perubahan rute disengaja (endpoint baru/ubah), perbarui EXPECTED_* di bawah (jalankan skrip pembangkit di
`.orchestration/phase-266.md` atau cetak nilainya dari `main.app.openapi()`) DAN dokumen `Docs/api-endpoints.md`.
Pemindahan kode antar modul (phase 266) wajib membiarkan test ini hijau tanpa perubahan.
"""

import hashlib
import json
import os
import unittest
from unittest import mock

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import main

EXPECTED_OPERATIONS = [
    ["GET", "/", "root__get"],
    ["GET", "/api/approval-policy", "get_policy_api_approval_policy_get"],
    ["PUT", "/api/approval-policy/settings", "put_policy_settings_api_approval_policy_settings_put"],
    ["POST", "/api/approval-rules", "create_rule_api_approval_rules_post"],
    ["DELETE", "/api/approval-rules/{rule_id}", "remove_rule_api_approval_rules__rule_id__delete"],
    ["PATCH", "/api/approval-rules/{rule_id}", "toggle_rule_api_approval_rules__rule_id__patch"],
    ["DELETE", "/api/approval-session", "clear_session_api_approval_session_delete"],
    ["GET", "/api/audit", "get_audit_api_audit_get"],
    ["GET", "/api/background", "list_background_api_background_get"],
    ["POST", "/api/background", "start_background_api_background_post"],
    ["POST", "/api/background/{run_id}/cancel", "cancel_background_api_background__run_id__cancel_post"],
    ["POST", "/api/background/{run_id}/seen", "seen_background_api_background__run_id__seen_post"],
    ["GET", "/api/backups", "get_backups_api_backups_get"],
    ["POST", "/api/backups", "post_backup_api_backups_post"],
    ["DELETE", "/api/backups/{name}", "remove_backup_api_backups__name__delete"],
    ["POST", "/api/backups/{name}/restore", "restore_endpoint_api_backups__name__restore_post"],
    ["GET", "/api/catalog", "list_catalog_api_catalog_get"],
    ["POST", "/api/catalog/import", "import_repo_api_catalog_import_post"],
    ["DELETE", "/api/catalog/{item_id}", "delete_catalog_item_api_catalog__item_id__delete"],
    ["GET", "/api/catalog/{item_id}", "get_catalog_item_api_catalog__item_id__get"],
    ["POST", "/api/catalog/{item_id}/approve", "approve_catalog_item_api_catalog__item_id__approve_post"],
    ["PUT", "/api/catalog/{item_id}/image", "set_catalog_image_api_catalog__item_id__image_put"],
    ["POST", "/api/catalog/{item_id}/reject", "reject_catalog_item_api_catalog__item_id__reject_post"],
    ["GET", "/api/chat-files/{file_id}/content", "get_chat_file_content_api_chat_files__file_id__content_get"],
    ["POST", "/api/chat/action-response", "chat_action_response_api_chat_action_response_post"],
    ["POST", "/api/chat/ask-user-response", "chat_ask_user_response_api_chat_ask_user_response_post"],
    ["POST", "/api/chat/stream", "chat_stream_api_chat_stream_post"],
    ["GET", "/api/checkpoints", "list_checkpoints_api_checkpoints_get"],
    ["POST", "/api/checkpoints/restore", "restore_checkpoints_api_checkpoints_restore_post"],
    ["GET", "/api/checkpoints/{checkpoint_id}/diff", "checkpoint_diff_api_checkpoints__checkpoint_id__diff_get"],
    ["DELETE", "/api/conversations", "delete_all_api_conversations_delete"],
    ["GET", "/api/conversations", "list_conversations_api_conversations_get"],
    ["POST", "/api/conversations", "create_conversation_api_conversations_post"],
    ["POST", "/api/conversations/archive-all", "archive_all_api_conversations_archive_all_post"],
    ["GET", "/api/conversations/latest", "latest_conversation_api_conversations_latest_get"],
    ["GET", "/api/conversations/titles", "search_titles_api_conversations_titles_get"],
    ["DELETE", "/api/conversations/{conversation_id}", "delete_conversation_api_conversations__conversation_id__delete"],
    ["GET", "/api/conversations/{conversation_id}", "read_conversation_api_conversations__conversation_id__get"],
    ["PATCH", "/api/conversations/{conversation_id}", "patch_conversation_api_conversations__conversation_id__patch"],
    ["POST", "/api/conversations/{conversation_id}/active-branch", "activate_branch_api_conversations__conversation_id__active_branch_post"],
    ["GET", "/api/conversations/{conversation_id}/active-path", "active_path_api_conversations__conversation_id__active_path_get"],
    ["POST", "/api/conversations/{conversation_id}/archive", "archive_conversation_api_conversations__conversation_id__archive_post"],
    ["POST", "/api/conversations/{conversation_id}/compact", "compact_api_conversations__conversation_id__compact_post"],
    ["POST", "/api/conversations/{conversation_id}/fork", "fork_branch_api_conversations__conversation_id__fork_post"],
    ["DELETE", "/api/conversations/{conversation_id}/goal", "delete_goal_api_conversations__conversation_id__goal_delete"],
    ["GET", "/api/conversations/{conversation_id}/goal", "get_goal_api_conversations__conversation_id__goal_get"],
    ["PUT", "/api/conversations/{conversation_id}/goal", "put_goal_api_conversations__conversation_id__goal_put"],
    ["DELETE", "/api/conversations/{conversation_id}/messages", "delete_messages_from_api_conversations__conversation_id__messages_delete"],
    ["GET", "/api/conversations/{conversation_id}/messages", "list_messages_api_conversations__conversation_id__messages_get"],
    ["GET", "/api/conversations/{conversation_id}/model", "get_conversation_model_api_conversations__conversation_id__model_get"],
    ["PUT", "/api/conversations/{conversation_id}/model", "put_conversation_model_api_conversations__conversation_id__model_put"],
    ["GET", "/api/conversations/{conversation_id}/pending-question", "conversation_pending_question_api_conversations__conversation_id__pending_question_get"],
    ["GET", "/api/conversations/{conversation_id}/pending-tool-call", "read_pending_tool_call_api_conversations__conversation_id__pending_tool_call_get"],
    ["DELETE", "/api/conversations/{conversation_id}/side-chat", "unpin_side_chat_api_conversations__conversation_id__side_chat_delete"],
    ["GET", "/api/conversations/{conversation_id}/side-chat", "read_side_chat_api_conversations__conversation_id__side_chat_get"],
    ["PUT", "/api/conversations/{conversation_id}/side-chat", "pin_side_chat_api_conversations__conversation_id__side_chat_put"],
    ["GET", "/api/conversations/{conversation_id}/todo", "get_conversation_todo_api_conversations__conversation_id__todo_get"],
    ["GET", "/api/curator", "get_curator_api_curator_get"],
    ["GET", "/api/curator/merges", "list_merges_api_curator_merges_get"],
    ["POST", "/api/curator/merges/{merge_id}/approve", "approve_merge_api_curator_merges__merge_id__approve_post"],
    ["POST", "/api/curator/merges/{merge_id}/reject", "reject_merge_api_curator_merges__merge_id__reject_post"],
    ["POST", "/api/curator/run", "run_curator_api_curator_run_post"],
    ["POST", "/api/curator/runs/{run_id}/restore", "restore_run_api_curator_runs__run_id__restore_post"],
    ["PUT", "/api/curator/settings", "put_curator_settings_api_curator_settings_put"],
    ["POST", "/api/export/document", "export_document_api_export_document_post"],
    ["POST", "/api/export/table", "export_table_api_export_table_post"],
    ["GET", "/api/files/{path}", "get_file_api_files__path__get"],
    ["GET", "/api/hooks", "list_hooks_api_hooks_get"],
    ["POST", "/api/hooks", "create_hook_api_hooks_post"],
    ["DELETE", "/api/hooks/{hook_id}", "delete_hook_api_hooks__hook_id__delete"],
    ["PATCH", "/api/hooks/{hook_id}", "update_hook_api_hooks__hook_id__patch"],
    ["POST", "/api/hooks/{hook_id}", "fire_hook_api_hooks__hook_id__post"],
    ["POST", "/api/hooks/{hook_id}/rotate", "rotate_hook_api_hooks__hook_id__rotate_post"],
    ["GET", "/api/inbox", "get_inbox_api_inbox_get"],
    ["GET", "/api/learning", "get_learning_api_learning_get"],
    ["POST", "/api/learning/learn", "learn_source_api_learning_learn_post"],
    ["GET", "/api/learning/proposals", "list_proposals_api_learning_proposals_get"],
    ["POST", "/api/learning/proposals/{proposal_id}/approve", "approve_proposal_api_learning_proposals__proposal_id__approve_post"],
    ["POST", "/api/learning/proposals/{proposal_id}/reject", "reject_proposal_api_learning_proposals__proposal_id__reject_post"],
    ["PUT", "/api/learning/settings", "put_learning_settings_api_learning_settings_put"],
    ["POST", "/api/maintenance/prune", "prune_now_api_maintenance_prune_post"],
    ["GET", "/api/mcp/oauth/callback", "mcp_oauth_callback_api_mcp_oauth_callback_get"],
    ["GET", "/api/mcp/servers", "list_mcp_servers_api_mcp_servers_get"],
    ["POST", "/api/mcp/servers", "add_mcp_server_api_mcp_servers_post"],
    ["DELETE", "/api/mcp/servers/{server_id}", "delete_mcp_server_api_mcp_servers__server_id__delete"],
    ["POST", "/api/mcp/servers/{server_id}/approve", "approve_mcp_server_api_mcp_servers__server_id__approve_post"],
    ["POST", "/api/mcp/servers/{server_id}/deny", "deny_mcp_server_api_mcp_servers__server_id__deny_post"],
    ["DELETE", "/api/mcp/servers/{server_id}/env/{variable}", "delete_mcp_env_api_mcp_servers__server_id__env__variable__delete"],
    ["PUT", "/api/mcp/servers/{server_id}/env/{variable}", "put_mcp_env_api_mcp_servers__server_id__env__variable__put"],
    ["DELETE", "/api/mcp/servers/{server_id}/oauth", "sign_out_mcp_oauth_api_mcp_servers__server_id__oauth_delete"],
    ["POST", "/api/mcp/servers/{server_id}/oauth/start", "start_mcp_oauth_api_mcp_servers__server_id__oauth_start_post"],
    ["GET", "/api/memories", "list_memories_api_memories_get"],
    ["POST", "/api/memories", "create_memory_api_memories_post"],
    ["GET", "/api/memories/search", "search_memories_api_memories_search_get"],
    ["DELETE", "/api/memories/{memory_id}", "delete_memory_api_memories__memory_id__delete"],
    ["PATCH", "/api/memories/{memory_id}", "update_memory_api_memories__memory_id__patch"],
    ["GET", "/api/memory/preferences", "list_preferences_api_memory_preferences_get"],
    ["DELETE", "/api/memory/preferences/{key}", "delete_preference_api_memory_preferences__key__delete"],
    ["PUT", "/api/memory/preferences/{key}", "update_preference_api_memory_preferences__key__put"],
    ["POST", "/api/memory/preferences/{key}/undo", "undo_preference_api_memory_preferences__key__undo_post"],
    ["GET", "/api/messages/explain-notes", "read_explain_notes_api_messages_explain_notes_get"],
    ["GET", "/api/messages/{message_id}/action-decisions", "read_action_decisions_api_messages__message_id__action_decisions_get"],
    ["DELETE", "/api/messages/{message_id}/feedback", "remove_feedback_api_messages__message_id__feedback_delete"],
    ["GET", "/api/messages/{message_id}/feedback", "read_feedback_api_messages__message_id__feedback_get"],
    ["PATCH", "/api/messages/{message_id}/feedback", "patch_feedback_comment_api_messages__message_id__feedback_patch"],
    ["PUT", "/api/messages/{message_id}/feedback", "put_feedback_api_messages__message_id__feedback_put"],
    ["GET", "/api/models", "list_models_api_models_get"],
    ["DELETE", "/api/models/{model_id}", "delete_model_api_models__model_id__delete"],
    ["PUT", "/api/models/{model_id}", "put_model_api_models__model_id__put"],
    ["GET", "/api/notifications", "list_notifications_api_notifications_get"],
    ["GET", "/api/notifications/channels", "notification_channels_api_notifications_channels_get"],
    ["POST", "/api/notifications/read", "read_notifications_api_notifications_read_post"],
    ["GET", "/api/notifications/stream", "stream_notifications_api_notifications_stream_get"],
    ["DELETE", "/api/pending-tool-calls/{pending_id}", "cancel_pending_tool_call_api_pending_tool_calls__pending_id__delete"],
    ["DELETE", "/api/permissions/folders", "remove_folder_api_permissions_folders_delete"],
    ["GET", "/api/permissions/folders", "list_folders_api_permissions_folders_get"],
    ["POST", "/api/permissions/folders", "add_folder_api_permissions_folders_post"],
    ["GET", "/api/personal", "get_personal_api_personal_get"],
    ["PUT", "/api/personal/{key}", "put_personal_api_personal__key__put"],
    ["GET", "/api/personal/{key}/history", "get_history_api_personal__key__history_get"],
    ["POST", "/api/personal/{key}/revert", "revert_personal_api_personal__key__revert_post"],
    ["GET", "/api/plugins", "list_plugins_api_plugins_get"],
    ["POST", "/api/plugins/install", "install_plugin_api_plugins_install_post"],
    ["DELETE", "/api/plugins/{name}", "remove_plugin_api_plugins__name__delete"],
    ["POST", "/api/plugins/{name}/approve", "approve_plugin_api_plugins__name__approve_post"],
    ["POST", "/api/plugins/{name}/reject", "reject_plugin_api_plugins__name__reject_post"],
    ["GET", "/api/proactive", "get_proactive_api_proactive_get"],
    ["POST", "/api/proactive/run", "run_proactive_api_proactive_run_post"],
    ["PUT", "/api/proactive/settings", "put_proactive_settings_api_proactive_settings_put"],
    ["GET", "/api/project-instructions", "get_project_instructions_api_project_instructions_get"],
    ["PUT", "/api/project-instructions", "put_project_instructions_api_project_instructions_put"],
    ["GET", "/api/providers", "list_providers_api_providers_get"],
    ["DELETE", "/api/providers/{provider_id}", "delete_provider_api_providers__provider_id__delete"],
    ["PUT", "/api/providers/{provider_id}", "put_provider_api_providers__provider_id__put"],
    ["POST", "/api/providers/{provider_id}/keys/reset", "reset_provider_keys_api_providers__provider_id__keys_reset_post"],
    ["GET", "/api/reminders", "list_reminders_api_reminders_get"],
    ["POST", "/api/reminders", "create_reminder_api_reminders_post"],
    ["POST", "/api/reminders/quick-create", "quick_create_reminder_api_reminders_quick_create_post"],
    ["DELETE", "/api/reminders/{reminder_id}", "delete_reminder_api_reminders__reminder_id__delete"],
    ["GET", "/api/reminders/{reminder_id}", "read_reminder_api_reminders__reminder_id__get"],
    ["PATCH", "/api/reminders/{reminder_id}", "patch_reminder_api_reminders__reminder_id__patch"],
    ["POST", "/api/reminders/{reminder_id}/complete", "complete_reminder_api_reminders__reminder_id__complete_post"],
    ["GET", "/api/remote", "get_remote_api_remote_get"],
    ["PUT", "/api/remote", "put_remote_api_remote_put"],
    ["DELETE", "/api/remote/devices/{device_id}", "revoke_device_api_remote_devices__device_id__delete"],
    ["POST", "/api/remote/pairing", "create_pairing_api_remote_pairing_post"],
    ["POST", "/api/remote/revoke-all", "revoke_all_api_remote_revoke_all_post"],
    ["GET", "/api/roles", "list_roles_api_roles_get"],
    ["PUT", "/api/roles/{role}", "put_role_api_roles__role__put"],
    ["GET", "/api/schedule/jobs", "list_jobs_api_schedule_jobs_get"],
    ["POST", "/api/schedule/jobs", "create_job_api_schedule_jobs_post"],
    ["DELETE", "/api/schedule/jobs/{job_id}", "delete_job_api_schedule_jobs__job_id__delete"],
    ["GET", "/api/schedule/jobs/{job_id}", "get_job_api_schedule_jobs__job_id__get"],
    ["PATCH", "/api/schedule/jobs/{job_id}", "update_job_api_schedule_jobs__job_id__patch"],
    ["POST", "/api/schedule/jobs/{job_id}/pause", "pause_job_api_schedule_jobs__job_id__pause_post"],
    ["POST", "/api/schedule/jobs/{job_id}/resume", "resume_job_api_schedule_jobs__job_id__resume_post"],
    ["POST", "/api/schedule/jobs/{job_id}/run-now", "run_job_now_api_schedule_jobs__job_id__run_now_post"],
    ["GET", "/api/schedule/jobs/{job_id}/runs", "list_runs_api_schedule_jobs__job_id__runs_get"],
    ["POST", "/api/schedule/preview", "preview_api_schedule_preview_post"],
    ["POST", "/api/schedule/runs/{run_id}/stop", "stop_run_api_schedule_runs__run_id__stop_post"],
    ["GET", "/api/search", "search_messages_api_search_get"],
    ["GET", "/api/secrets", "list_secrets_api_secrets_get"],
    ["DELETE", "/api/secrets/{name}", "delete_secret_api_secrets__name__delete"],
    ["PUT", "/api/secrets/{name}", "put_secret_api_secrets__name__put"],
    ["POST", "/api/secrets/{name}/test", "test_secret_api_secrets__name__test_post"],
    ["GET", "/api/settings/budget", "get_budget_api_settings_budget_get"],
    ["PUT", "/api/settings/budget", "put_budget_api_settings_budget_put"],
    ["GET", "/api/settings/retention", "get_retention_api_settings_retention_get"],
    ["PUT", "/api/settings/retention", "put_retention_api_settings_retention_put"],
    ["GET", "/api/setup/status", "get_setup_status_api_setup_status_get"],
    ["GET", "/api/shell-output/{output_id}", "get_shell_output_api_shell_output__output_id__get"],
    ["GET", "/api/skill-proposals", "list_skill_proposals_api_skill_proposals_get"],
    ["GET", "/api/skill-proposals/{name}", "get_skill_proposal_api_skill_proposals__name__get"],
    ["POST", "/api/skill-proposals/{name}/approve", "approve_skill_api_skill_proposals__name__approve_post"],
    ["POST", "/api/skill-proposals/{name}/reject", "reject_skill_api_skill_proposals__name__reject_post"],
    ["GET", "/api/skills", "list_skills_api_skills_get"],
    ["POST", "/api/skills/install", "install_skill_api_skills_install_post"],
    ["DELETE", "/api/skills/{name}", "delete_skill_api_skills__name__delete"],
    ["GET", "/api/skills/{name}", "get_skill_api_skills__name__get"],
    ["POST", "/api/skills/{name}/enabled", "set_skill_enabled_api_skills__name__enabled_post"],
    ["POST", "/api/skills/{name}/feedback", "skill_feedback_api_skills__name__feedback_post"],
    ["POST", "/api/skills/{name}/restore", "restore_skill_api_skills__name__restore_post"],
    ["POST", "/api/skills/{name}/rollback", "rollback_skill_api_skills__name__rollback_post"],
    ["GET", "/api/subagents/profiles", "list_profiles_api_subagents_profiles_get"],
    ["POST", "/api/subagents/profiles", "create_profile_api_subagents_profiles_post"],
    ["POST", "/api/subagents/profiles-reset-defaults", "reset_defaults_api_subagents_profiles_reset_defaults_post"],
    ["DELETE", "/api/subagents/profiles/{profile_id}", "delete_profile_api_subagents_profiles__profile_id__delete"],
    ["GET", "/api/subagents/profiles/{profile_id}", "get_profile_api_subagents_profiles__profile_id__get"],
    ["PATCH", "/api/subagents/profiles/{profile_id}", "update_profile_api_subagents_profiles__profile_id__patch"],
    ["POST", "/api/subagents/profiles/{profile_id}/duplicate", "duplicate_profile_api_subagents_profiles__profile_id__duplicate_post"],
    ["GET", "/api/subagents/runs", "list_runs_api_subagents_runs_get"],
    ["GET", "/api/subagents/settings", "get_settings_api_subagents_settings_get"],
    ["PUT", "/api/subagents/settings", "update_settings_api_subagents_settings_put"],
    ["GET", "/api/subagents/tool-warnings", "tool_warnings_api_subagents_tool_warnings_get"],
    ["GET", "/api/subagents/tools", "tool_catalog_api_subagents_tools_get"],
    ["GET", "/api/supervisor", "supervisor_status_api_supervisor_get"],
    ["POST", "/api/supervisor/registry/{name}/withdraw", "withdraw_api_supervisor_registry__name__withdraw_post"],
    ["GET", "/api/supervisor/skill-requests", "list_skill_requests_api_supervisor_skill_requests_get"],
    ["POST", "/api/supervisor/skill-requests/process", "process_skill_request_api_supervisor_skill_requests_process_post"],
    ["GET", "/api/supervisor/tools", "list_tools_api_supervisor_tools_get"],
    ["POST", "/api/supervisor/tools/{name}/approve", "approve_tool_api_supervisor_tools__name__approve_post"],
    ["DELETE", "/api/supervisor/tools/{name}/env/{variable}", "clear_tool_env_api_supervisor_tools__name__env__variable__delete"],
    ["PUT", "/api/supervisor/tools/{name}/env/{variable}", "set_tool_env_api_supervisor_tools__name__env__variable__put"],
    ["POST", "/api/supervisor/tools/{name}/reject", "reject_tool_api_supervisor_tools__name__reject_post"],
    ["GET", "/api/tasks", "list_tasks_api_tasks_get"],
    ["GET", "/api/tasks/{task_id}", "get_task_api_tasks__task_id__get"],
    ["GET", "/api/tasks/{task_id}/events", "task_events_api_tasks__task_id__events_get"],
    ["POST", "/api/tasks/{task_id}/stop", "stop_task_api_tasks__task_id__stop_post"],
    ["GET", "/api/telegram", "get_telegram_api_telegram_get"],
    ["PUT", "/api/telegram", "put_telegram_api_telegram_put"],
    ["DELETE", "/api/telegram/ids/{telegram_id}", "remove_id_api_telegram_ids__telegram_id__delete"],
    ["POST", "/api/telegram/pairing", "telegram_pairing_api_telegram_pairing_post"],
    ["GET", "/api/tool-hooks", "list_hooks_api_tool_hooks_get"],
    ["POST", "/api/tool-hooks", "create_hook_api_tool_hooks_post"],
    ["PUT", "/api/tool-hooks/settings", "put_settings_api_tool_hooks_settings_put"],
    ["DELETE", "/api/tool-hooks/{hook_id}", "delete_hook_api_tool_hooks__hook_id__delete"],
    ["PATCH", "/api/tool-hooks/{hook_id}", "patch_hook_api_tool_hooks__hook_id__patch"],
    ["POST", "/api/tool-hooks/{hook_id}/approve", "approve_hook_api_tool_hooks__hook_id__approve_post"],
    ["POST", "/api/tool-hooks/{hook_id}/disable", "disable_hook_api_tool_hooks__hook_id__disable_post"],
    ["POST", "/api/tool-hooks/{hook_id}/test", "test_hook_api_tool_hooks__hook_id__test_post"],
    ["POST", "/api/tts", "text_to_speech_api_tts_post"],
    ["GET", "/api/usage", "get_usage_api_usage_get"],
    ["GET", "/api/workflows", "list_workflows_api_workflows_get"],
    ["POST", "/api/workflows", "create_workflow_api_workflows_post"],
    ["GET", "/api/workflows/runs", "list_runs_api_workflows_runs_get"],
    ["GET", "/api/workflows/runs/{run_id}", "get_run_api_workflows_runs__run_id__get"],
    ["POST", "/api/workflows/runs/{run_id}/approve", "approve_run_api_workflows_runs__run_id__approve_post"],
    ["POST", "/api/workflows/runs/{run_id}/cancel", "cancel_run_api_workflows_runs__run_id__cancel_post"],
    ["POST", "/api/workflows/runs/{run_id}/reject", "reject_run_api_workflows_runs__run_id__reject_post"],
    ["POST", "/api/workflows/runs/{run_id}/resume", "resume_run_api_workflows_runs__run_id__resume_post"],
    ["DELETE", "/api/workflows/{workflow_id}", "delete_workflow_api_workflows__workflow_id__delete"],
    ["PUT", "/api/workflows/{workflow_id}", "update_workflow_api_workflows__workflow_id__put"],
    ["POST", "/api/workflows/{workflow_id}/run", "run_workflow_api_workflows__workflow_id__run_post"],
    ["GET", "/health", "health_health_get"],
]
# Phase 282-FE2: pending-question GET; existing operations hash unchanged when excluded.
# Phase 283-FE menambah discovery GET riset. Hash dibangkitkan ulang dari
# main.app.openapi() dengan seluruh client layanan dimock pada gate offline.
EXPECTED_CONTRACT_SHA256 = "0da620e5dd0b7fae0a68cb0ce51cd9cdcd68b794698068d54c40fd3ff384b60c"  # Fase 15.5-h: + /api/tool-hooks* (8 rute); sebelumnya: Fase 15.5-g: + /api/workflows* (11 rute); sebelumnya: Fase 15.5-f: + /api/background* (4 rute); sebelumnya: Fase 15.5-e: + /api/hooks* (6 rute); sebelumnya: Fase 15.5-d: + /api/proactive* (3 rute); sebelumnya: Fase 15.5-b: + GET/PUT/DELETE /api/conversations/{id}/goal; sebelumnya: Fase 15.5-a: + GET /api/conversations/{id}/todo; sebelumnya: Fase 15.4-f: + GET/PUT /api/project-instructions; sebelumnya: Fase 15.4-e: + /api/personal* (4 rute); sebelumnya: Fase 15.4-d: + POST /api/learning/learn; sebelumnya: Fase 15.4-c: + /api/curator* (7 rute), MemoryUpdate.state; sebelumnya: Fase 15.4-b: + /api/learning* (5 rute); sebelumnya: Fase 15.3-f: + GET /api/usage; sebelumnya: Fase 15.3-e: + POST /api/providers/{id}/keys/reset, ProviderBody.extra_key_refs; sebelumnya: Fase 15.3-d: + GET/PUT /api/conversations/{id}/model; sebelumnya: Fase 15.3-c: + POST /api/conversations/{id}/compact; sebelumnya: Fase 15.1-j: + GET /api/shell-output/{output_id}; sebelumnya: Fase 15.1-f: + /api/approval-policy (GET, PUT /settings), /api/approval-rules (POST, PATCH, DELETE /{id}), DELETE /api/approval-session; sebelumnya: Fase 15.1-e: + GET /api/checkpoints, + GET /api/checkpoints/{id}/diff, + POST /api/checkpoints/restore; sebelumnya: Fase 12 (D10): + PATCH /api/memories/{id}, + OAuth server MCP, deskripsi proses worker;  # Fase 9.5: + skill-requests, restore; approve/reject pindah ke supervisor router
# Urutan terdaftar = dari paling LUAR ke paling DALAM (RequestId paling luar sejak Phase 272; CORS tepat di dalamnya agar 413 tetap berheader CORS).
EXPECTED_MIDDLEWARE = ["RequestIdMiddleware", "CORSMiddleware", "LocalAccessMiddleware", "DbNewerGuard", "BodySizeLimitMiddleware", "UploadSizeLimitMiddleware"]


class RouteInventoryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.spec = main.app.openapi()

    def test_operations_are_unchanged(self) -> None:
        operations = [
            [method.upper(), path, operation.get("operationId")]
            for path, methods in sorted(self.spec["paths"].items())
            for method, operation in sorted(methods.items())
        ]
        self.assertEqual(operations, EXPECTED_OPERATIONS)

    def test_openapi_contract_is_unchanged(self) -> None:
        contract = {
            path: {
                method: {key: operation.get(key) for key in ("operationId", "description", "parameters", "requestBody", "responses")}
                for method, operation in methods.items()
            }
            for path, methods in self.spec["paths"].items()
        }
        digest = hashlib.sha256(json.dumps(contract, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        self.assertEqual(digest, EXPECTED_CONTRACT_SHA256)

    def test_middleware_order_is_unchanged(self) -> None:
        self.assertEqual([middleware.cls.__name__ for middleware in main.app.user_middleware], EXPECTED_MIDDLEWARE)


if __name__ == "__main__":
    unittest.main()
