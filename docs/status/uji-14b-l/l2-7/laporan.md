# L2.7 describeError + errorFrom 422: laporan

## Yang dibuat
- `apps/ui/src/lib/describe-error.ts`: peta `code` → judul + saran (148 kode: semua kode di `services/agent/docs/kode-galat.md` + `offline` dari UI). `describeError(cause)`, `describeCode`, `fieldErrors`. Kode tak dikenal: pesan asli, lalu kode mentah, tanpa saran.
- `lib/api.ts`: `ApiError.fields` (argumen ke-5). `errorFrom` mengurai 422 mentah (`detail[]`) dan 422 terbungkus backend (`detail.errors[]`) menjadi kolom → pesan (`loc` tanpa `body`/`query`/`path`; `""` = galat badan; pesan pertama per kolom). Kode 422 mentah = `validation_error`.
- Titik bersama yang diganti: `notify.error` (`lib/notify.ts`): bila `cause` adalah `ApiError` berkode dikenal, toast menambah saran sebagai `description`. Teks utama tetap dari pemanggil (konteks aksi) dan kode tetap ditempel.
- Tes: `describe-error.test.ts` (tiap kode di dokumen punya teks, dikenal, fallback, offline, kolom), `api.test.ts` (422 dua bentuk).

## Perlu persetujuan pemilik: tabel teks (Inggris, sentence case)
Teks ini tidak ada di mockup; semua baru.

| Kode | Judul | Saran |
|---|---|---|
| `provider_unconfigured` | No model provider set up | Add an API key in Settings, Models. |
| `provider_rejected` | Provider rejected the key | Check the API key in Settings, Models. |
| `rate_limited` | Rate limit reached | Wait a moment, then try again. |
| `provider_unavailable` | Provider is unavailable | The provider has a problem. Try again shortly. |
| `network` | Network problem | Check your connection and try again. |
| `unknown` | Something went wrong | Try again. If it repeats, check Diagnostics. |
| `timeout` | Request timed out | Try again. |
| `budget_exceeded` | Task limit reached | Raise the limit in Settings, Usage, or start a new task. |
| `interrupted` | Task was interrupted | Works closed while it ran. Send the message again. |
| `cancelled` | Stopped | You stopped this task. |
| `image_generation_unavailable` | Image generation unavailable | Choose a model that can create images. |
| `activity_empty` | Nothing to show | This activity has no recorded steps. |
| `archive_conflict` | Archive conflict | The chat changed. Reload and try again. |
| `backup_not_found` | Backup not found | Pick another backup. |
| `bad_source` | Source not valid | Check the source address. |
| `body_too_large` | Request too large | Send less data at once. |
| `builtin_provider` | Built-in provider | Built-in providers cannot be changed. |
| `catalog_feed_folder_invalid` | Catalog folder not valid | Choose a different folder. |
| `catalog_item_not_found` | Catalog item not found | Refresh the catalog. |
| `catalog_quota` | Catalog limit reached | Try again later. |
| `catalog_sync_running` | Catalog is syncing | Wait for the sync to finish. |
| `chapter_not_found` | Chapter not found | The chat changed. Reload it. |
| `checkpoint_not_found` | Checkpoint not found | It may have been removed. |
| `component_missing` | Component missing | Install the missing component first. |
| `confirm_required` | Confirmation needed | Confirm to continue. |
| `conversation_archived` | Chat is archived | Restore the chat to continue. |
| `conversation_busy` | Chat is busy | Wait for the current reply to finish. |
| `conversation_not_found` | Chat not found | It may have been deleted. |
| `conversation_or_message_not_found` | Chat or message not found | It may have been deleted. |
| `db_corrupt` | Data file is damaged | Restore a backup from Recovery. |
| `db_newer` | Data is from a newer version | Update Works to open it. |
| `default_profile_in_use` | Default profile in use | Switch the default profile first. |
| `deleted_skill_not_found` | Deleted skill not found | It may be gone for good. |
| `device_not_found` | Device not found | Pair the device again. |
| `device_token_required` | Device not paired | Pair this device first. |
| `env_variable_not_declared` | Variable not declared | Declare the variable first. |
| `envelope_changed` | Schedule changed | Reload and try again. |
| `explain_invalid_output` | Explanation failed | The model gave an unusable answer. Try again. |
| `explain_limit_reached` | Explain limit reached | Remove an older note first. |
| `explain_model_failed` | Explanation failed | The model could not answer. Try again. |
| `explain_note_not_found` | Note not found | It may have been deleted. |
| `explain_timeout` | Explanation timed out | Try again. |
| `export_failed` | Export failed | Try again. |
| `extension_token_not_found` | Extension token not found | Create a new token. |
| `favicon_not_found` | Icon not found | The site has no icon. |
| `file_expired` | File expired | Add the file again. |
| `file_not_found` | File not found | It may have been moved or deleted. |
| `folder_not_found` | Folder not found | Choose an existing folder. |
| `fork_path_too_long` | Branch path too long | Start a new chat instead. |
| `git_no_folder` | No folder set | Set a work folder first. |
| `git_worktree_invalid` | Worktree not valid | Check the work folder. |
| `hook_not_found` | Hook not found | It may have been removed. |
| `internal_error` | Internal error | Try again. If it repeats, check Diagnostics. |
| `invalid_anchor` | Selection not valid | Select the text again. |
| `invalid_answer` | Answer not valid | Answer the question again. |
| `invalid_body` | Request not valid | Try again. |
| `invalid_branch_target` | Branch not valid | Pick another message. |
| `invalid_chapter` | Chapter not valid | Check the chapter details. |
| `invalid_checkpoints` | Checkpoints not valid | Check the checkpoint list. |
| `invalid_domain` | Domain not valid | Check the address. |
| `invalid_due_at` | Due time not valid | Pick a later time. |
| `invalid_envelope` | Schedule not valid | Check the schedule. |
| `invalid_hook_token` | Hook token not valid | Check the token. |
| `invalid_quote` | Quote not valid | Select the text again. |
| `invalid_retention` | Retention not valid | Pick another value. |
| `invalid_rule` | Rule not valid | Check the rule. |
| `invalid_secret_name` | Secret name not valid | Use letters, digits and underscores. |
| `invalid_setting` | Setting not valid | Pick another value. |
| `invalid_settings` | Settings not valid | Check the values. |
| `invalid_side_chat` | Side chat not valid | Try again. |
| `link_not_allowed` | Link not allowed | Use another link. |
| `mcp_env_not_found` | Variable not found | Add the variable first. |
| `mcp_not_approved` | Server not approved | Approve the server first. |
| `mcp_not_oauth` | Not an OAuth server | This server does not use sign-in. |
| `mcp_oauth_waiting` | Waiting for sign-in | Finish signing in first. |
| `mcp_secret_cleanup_failed` | Secret cleanup failed | Remove the secret by hand. |
| `mcp_server_exists` | Server already exists | Use another name. |
| `mcp_server_not_found` | Server not found | It may have been removed. |
| `memory_not_found` | Memory not found | It may have been deleted. |
| `message_not_found` | Message not found | It may have been deleted. |
| `method_not_allowed` | Action not allowed | Use the app instead. |
| `name_invalid` | Name not valid | Use another name. |
| `needs_approval` | Needs approval | Approve the action first. |
| `no_approvable_action` | Nothing to approve | There is no pending action. |
| `no_backup` | No backup found | Create a backup first. |
| `not_available_remotely` | Not available remotely | Use Works on the computer. |
| `not_damaged` | Data is not damaged | No recovery needed. |
| `not_found` | Not found | It may have been deleted. |
| `not_running` | Not running | Start it first. |
| `output_not_found` | Output not found | It may have expired. |
| `pairing_failed` | Pairing failed | Check the code and try again. |
| `pending_branch_changed` | Branch changed | Reload the chat and answer again. |
| `pending_question_not_found` | Question not found | It may have been answered. |
| `pending_question_unavailable` | Question unavailable | Try again shortly. |
| `pending_resume_generation_unavailable` | Cannot continue reply | Send your message again. |
| `pending_running` | Question in progress | Wait for it to finish. |
| `pipeline_incomplete` | Pipeline incomplete | Finish the earlier steps. |
| `plugin_not_installed` | Plugin not installed | Install it first. |
| `plugin_proposal_not_found` | Proposal not found | It may have been handled. |
| `profile_not_found` | Profile not found | It may have been removed. |
| `queue_full` | Queue is full | Wait, then try again. |
| `quote_not_in_message` | Quote not in message | Select the text again. |
| `read_and_outbound` | Read and send blocked | This mix of access is not allowed. |
| `reminder_failed` | Reminder failed | Check the reminder and retry. |
| `reminder_not_found` | Reminder not found | It may have been removed. |
| `remote_disabled` | Remote access is off | Turn it on in Settings. |
| `resume_in_progress` | Reply in progress | Wait for it to finish. |
| `rule_not_found` | Rule not found | It may have been removed. |
| `run_active` | Run is active | Wait for it to finish. |
| `run_not_found` | Run not found | It may have been removed. |
| `run_not_running` | Run is not running | Nothing to stop. |
| `scan_failed` | Scan failed | Try again. |
| `secret_not_stored` | Secret not stored | Add the secret first. |
| `side_chat_not_found` | Side chat not found | It may have been closed. |
| `side_chat_unsupported` | Side chat not supported | Use the main chat. |
| `skill_env_not_found` | Skill variable not found | Add the variable first. |
| `skill_not_found` | Skill not found | It may have been removed. |
| `skill_proposal_not_found` | Proposal not found | It may have been handled. |
| `skill_requirements_unmet` | Skill requirements not met | Install what the skill needs. |
| `skill_unavailable` | Skill unavailable | Enable the skill first. |
| `source_not_found` | Source not found | It may have been removed. |
| `task_not_found` | Task not found | It may have been removed. |
| `task_not_running` | Task is not running | Nothing to stop. |
| `task_still_running` | Task still running | Wait for it to finish. |
| `tasks_running` | Tasks are running | Wait for them to finish. |
| `telegram_id_not_found` | Telegram ID not found | Check the ID. |
| `text_required` | Text needed | Enter some text. |
| `title_required` | Title needed | Enter a title. |
| `token_required` | Token needed | Create a token first. |
| `too_many_attempts` | Too many attempts | Wait a moment, then try again. |
| `too_many_side_chats` | Too many side chats | Close one first. |
| `tool_candidate_not_found` | Tool not found | It may have been removed. |
| `tool_unavailable` | Tool unavailable | Enable the tool first. |
| `tree_disabled` | Branching is off | Turn it on in Settings. |
| `tree_incognito_unsupported` | Branching unavailable | Not available in private chats. |
| `tts_failed` | Speech failed | Try again. |
| `ui_not_available` | Page not available | Open Works on the computer. |
| `unknown_model` | Unknown model | Pick another model. |
| `validation_error` | Check the form | Some fields are not valid. |
| `vault_not_found` | Vault not found | It may have been removed. |
| `work_folder_invalid` | Work folder not valid | Choose another folder. |
| `workflow_not_found` | Workflow not found | It may have been removed. |
| `worktree_unavailable` | Worktree unavailable | Check the work folder. |
| `approval_expired` | Approval expired | Ask again to get a new card. |
| `execution_uncertain` | Result unknown | Check the result before running it again. |
| `blocked_by_hook` | Blocked by a hook | A hook refused this action. |
| `exit_nonzero` | Command failed | The command exited with an error. |
| `offline` | Cannot reach Works | Restart Works or check Diagnostics. |

## Belum / tidak dicek
- Tidak ada uji Electron/visual (sesuai brief; pemakaian penuh = L6.3). Tampilan `description` toast di Toaster belum dilihat.
- Form belum memakai `fieldErrors` (hanya tersedia); kotak galat chat (L6.3) tidak disentuh.
- `http_<status>` tidak dipetakan: jatuh ke pesan asli. Lint: 0 galat (38 peringatan lama).
