# Data audit ekosistem dari manifes (2026-10-30)

Dihasilkan `scripts/manual/audit_manifest.py` (tanpa DB, tanpa jaringan). Analisis: [audit-ekosistem-2.md](audit-ekosistem-2.md).

**143 item manifes** (46 mcp, 10 plugin, 87 skill) dan **59 tool bawaan**.

## Per kategori
| Kategori | skill | mcp | plugin |
|---|---|---|---|
| data | 0 | 1 | 0 |
| devops | 0 | 14 | 0 |
| dokumen | 8 | 0 | 0 |
| gaya-hidup | 0 | 2 | 0 |
| google | 28 | 1 | 0 |
| kode | 26 | 1 | 10 |
| kreatif | 2 | 4 | 0 |
| perencanaan | 14 | 0 | 0 |
| produktivitas | 6 | 14 | 0 |
| riset | 3 | 9 | 0 |

## Item
| Kategori | Id | Jenis | Sumber | Lisensi | Prasyarat | Tool baca (MCP) | Catatan | Token ringkasan |
|---|---|---|---|---|---|---|---|---|
| data | `excel-files` | mcp | wave3e-excel-mcp.json | MIT | uvx | - | stdio; env EXCEL_FILES_PATH | 50 |
| devops | `betterstack` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| devops | `buildkite` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| devops | `circleci` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| devops | `cloudflare` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 25 |
| devops | `datadog` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 27 |
| devops | `gitlab` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 27 |
| devops | `grafana` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 27 |
| devops | `neon` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 25 |
| devops | `netlify` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 23 |
| devops | `postman` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| devops | `railway` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 24 |
| devops | `semgrep` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 27 |
| devops | `sentry` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 25 |
| devops | `vercel` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 24 |
| dokumen | `anthropic-theme-factory` | skill | wave3a-skills.json | Apache-2.0 | - | - | - | 20 |
| dokumen | `ao-documentation-and-adrs` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| dokumen | `hermes-architecture-diagram` | skill | bawaan | MIT | - | - | - | 19 |
| dokumen | `hermes-humanizer` | skill | bawaan | MIT | - | - | - | 18 |
| dokumen | `hermes-microsoft-office` | skill | wave3c-skills.json | MIT | python | - | G4 high, manual | 23 |
| dokumen | `hermes-pdf` | skill | wave3c-skills.json | MIT | python | - | G4 high, manual | 20 |
| dokumen | `mp-writing-for-agents` | skill | wave1-skills.json | MIT | - | - | - | 26 |
| dokumen | `openclaw-nano-pdf` | skill | wave3a-skills.json | MIT | nano-pdf | - | lewat CLI (`run_shell`) | 20 |
| gaya-hidup | `alltrails` | mcp | wave2-mcp-oauth.json | MIT | - | - | http | 28 |
| gaya-hidup | `strava` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 24 |
| google | `google-workspace` | mcp | bawaan | MIT | uvx | check_drive_file_public_access, get_contact, get_contact_group, get_doc_as_markdown, get_doc_content, get_drive_file_content, get_drive_file_permissions, get_events, get_gmail_attachment_content, get_gmail_message_content, get_gmail_messages_content_batch, get_gmail_thread_content, get_gmail_threads_content_batch, get_spreadsheet_info, get_task, get_task_list, inspect_doc_structure, list_calendars, list_contact_groups, list_contacts, list_docs_in_folder, list_drive_items, list_gmail_filters, list_gmail_labels, list_sheet_tables, list_spreadsheets, list_task_lists, list_tasks, query_freebusy, read_sheet_values, search_contacts, search_docs, search_drive_files, search_gmail_messages | stdio; env GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET | 37 |
| google | `gws-calendar` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 24 |
| google | `gws-calendar-agenda` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 27 |
| google | `gws-calendar-insert` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 21 |
| google | `gws-docs` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 19 |
| google | `gws-docs-write` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 22 |
| google | `gws-drive` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 26 |
| google | `gws-drive-upload` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 25 |
| google | `gws-forms` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 19 |
| google | `gws-gmail` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 21 |
| google | `gws-gmail-forward` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 23 |
| google | `gws-gmail-read` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 26 |
| google | `gws-gmail-reply` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 27 |
| google | `gws-gmail-reply-all` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 28 |
| google | `gws-gmail-send` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 18 |
| google | `gws-gmail-triage` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 27 |
| google | `gws-keep` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 19 |
| google | `gws-meet` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 20 |
| google | `gws-people` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 23 |
| google | `gws-shared` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 33 |
| google | `gws-sheets` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 23 |
| google | `gws-sheets-append` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 24 |
| google | `gws-sheets-read` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 24 |
| google | `gws-slides` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 23 |
| google | `gws-tasks` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 23 |
| google | `gws-workflow-email-to-task` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 29 |
| google | `gws-workflow-meeting-prep` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 33 |
| google | `gws-workflow-standup-report` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 29 |
| google | `gws-workflow-weekly-digest` | skill | wave3d-gws-skills.json | Apache-2.0 | gws | - | lewat CLI (`run_shell`) | 31 |
| kode | `ref-git` | mcp | bawaan | MIT | uvx, git | - | stdio | 30 |
| kode | `anthropic-agent-sdk-dev` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 9 |
| kode | `anthropic-claude-code-setup` | plugin | wave3f-plugins.json | Apache-2.0 | - | - | - | 29 |
| kode | `anthropic-claude-md-management` | plugin | wave3f-plugins.json | Apache-2.0 | - | - | - | 31 |
| kode | `anthropic-code-review` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 26 |
| kode | `anthropic-commit-commands` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 26 |
| kode | `anthropic-feature-dev` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 33 |
| kode | `anthropic-frontend-design` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 12 |
| kode | `anthropic-mcp-server-dev` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 50 |
| kode | `anthropic-plugin-dev` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 35 |
| kode | `anthropic-skill-creator` | plugin | wave2-plugins.json | Apache-2.0 | - | - | - | 60 |
| kode | `ao-api-and-interface-design` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-ci-cd-and-automation` | skill | wave1-skills.json | MIT | - | - | - | 52 |
| kode | `ao-code-review-and-quality` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-code-simplification` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-deprecation-and-migration` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-frontend-ui-engineering` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-git-workflow-and-versioning` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-observability-and-instrumentation` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-performance-optimization` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `ao-security-and-hardening` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| kode | `hermes-requesting-code-review` | skill | bawaan | MIT | - | - | - | 15 |
| kode | `hermes-simplify-code` | skill | bawaan | MIT | - | - | - | 17 |
| kode | `hermes-systematic-debugging` | skill | bawaan | MIT | - | - | - | 18 |
| kode | `hermes-test-driven-development` | skill | bawaan | MIT | - | - | - | 14 |
| kode | `mp-domain-modeling` | skill | wave1-skills.json | MIT | - | - | - | 38 |
| kode | `mp-improve-codebase-architecture` | skill | wave1-skills.json | MIT | - | - | - | 32 |
| kode | `openclaw-github` | skill | wave3a-skills.json | MIT | gh | - | lewat CLI (`run_shell`) | 17 |
| kode | `openclaw-skill-creator` | skill | bawaan | MIT | - | - | - | 17 |
| kode | `sp-finishing-a-development-branch` | skill | wave1-skills.json | MIT | - | - | - | 26 |
| kode | `sp-receiving-code-review` | skill | wave1-skills.json | MIT | - | - | - | 59 |
| kode | `sp-requesting-code-review` | skill | wave1-skills.json | MIT | - | - | - | 27 |
| kode | `sp-systematic-debugging` | skill | wave1-skills.json | MIT | - | - | env COUNT, POLLUTION_CHECK, TEST_FILE, TEST_FILES, TEST_PATTERN, TOTAL | 23 |
| kode | `sp-test-driven-development` | skill | wave1-skills.json | MIT | - | - | - | 20 |
| kode | `sp-using-git-worktrees` | skill | wave1-skills.json | MIT | - | - | - | 49 |
| kode | `sp-verification-before-completion` | skill | wave1-skills.json | MIT | - | - | - | 57 |
| kode | `sp-writing-skills` | skill | wave1-skills.json | MIT | - | - | - | 25 |
| kreatif | `canva` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 24 |
| kreatif | `figma` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| kreatif | `gamma` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 28 |
| kreatif | `miro` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| kreatif | `anthropic-algorithmic-art` | skill | wave3a-skills.json | Apache-2.0 | - | - | - | 20 |
| kreatif | `anthropic-web-artifacts-builder` | skill | wave3c-skills.json | Apache-2.0 | node | - | G4 high, manual | 48 |
| perencanaan | `ao-context-engineering` | skill | wave1-skills.json | MIT | - | - | - | 50 |
| perencanaan | `ao-idea-refine` | skill | wave1-skills.json | MIT | - | - | env IDEAS_DIR | 60 |
| perencanaan | `ao-incremental-implementation` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| perencanaan | `ao-planning-and-task-breakdown` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| perencanaan | `ao-shipping-and-launch` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| perencanaan | `ao-spec-driven-development` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| perencanaan | `mp-grill-me` | skill | wave1-skills.json | MIT | - | - | - | 13 |
| perencanaan | `mp-handoff` | skill | wave1-skills.json | MIT | - | - | - | 22 |
| perencanaan | `mp-prototype` | skill | wave1-skills.json | MIT | - | - | - | 45 |
| perencanaan | `mp-retro` | skill | wave1-skills.json | MIT | - | - | - | 11 |
| perencanaan | `mp-to-spec` | skill | wave1-skills.json | MIT | - | - | - | 38 |
| perencanaan | `mp-triage` | skill | wave1-skills.json | MIT | - | - | - | 34 |
| perencanaan | `sp-dispatching-parallel-agents` | skill | wave1-skills.json | MIT | - | - | - | 27 |
| perencanaan | `sp-writing-plans` | skill | wave1-skills.json | MIT | - | - | - | 21 |
| produktivitas | `airtable` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 24 |
| produktivitas | `asana` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 25 |
| produktivitas | `atlassian` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 28 |
| produktivitas | `calendly` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 25 |
| produktivitas | `clickup` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| produktivitas | `craft` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 25 |
| produktivitas | `dropbox` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| produktivitas | `fireflies` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 30 |
| produktivitas | `linear` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 27 |
| produktivitas | `monday` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| produktivitas | `notion` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 28 |
| produktivitas | `ref-memory` | mcp | bawaan | Apache-2.0 | npx | read_graph, search_nodes, open_nodes | stdio | 25 |
| produktivitas | `ref-sequential` | mcp | bawaan | Apache-2.0 | npx | sequentialthinking | stdio | 17 |
| produktivitas | `todoist` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 26 |
| produktivitas | `hermes-document-to-action-items` | skill | bawaan | MIT | - | - | - | 16 |
| produktivitas | `hermes-meeting-action-items` | skill | bawaan | MIT | - | - | - | 16 |
| produktivitas | `hermes-weekly-review-planning` | skill | bawaan | MIT | - | - | - | 17 |
| produktivitas | `openclaw-notion` | skill | wave3a-skills.json | MIT | curl | - | env NOTION_API_TOKEN | 20 |
| produktivitas | `openclaw-obsidian` | skill | wave3a-skills.json | MIT | obsidian | - | lewat CLI (`run_shell`) | 18 |
| produktivitas | `openclaw-trello` | skill | wave3a-skills.json | MIT | curl, jq | - | lewat CLI (`run_shell`); env TRELLO_API_KEY, TRELLO_TOKEN | 15 |
| riset | `aws-knowledge` | mcp | wave1-mcp.json | MIT | - | - | http | 22 |
| riset | `deepwiki` | mcp | wave1-mcp.json | MIT | - | - | http | 40 |
| riset | `hugging-face` | mcp | wave2-mcp-oauth.json | MIT | - | - | http/oauth | 29 |
| riset | `microsoft-learn` | mcp | wave1-mcp.json | MIT | - | - | http | 22 |
| riset | `ref-context7` | mcp | bawaan | MIT | npx | resolve-library-id, query-docs | stdio | 19 |
| riset | `ref-fetch` | mcp | bawaan | MIT | uvx | - | stdio | 28 |
| riset | `ref-time` | mcp | bawaan | MIT | uvx | get_current_time, convert_time | stdio | 20 |
| riset | `twilio-docs` | mcp | wave1-mcp.json | MIT | - | - | http | 15 |
| riset | `wolfram` | mcp | wave1-mcp.json | MIT | - | - | http | 22 |
| riset | `hermes-arxiv` | skill | bawaan | MIT | - | - | - | 14 |
| riset | `mp-research` | skill | wave1-skills.json | MIT | - | - | - | 60 |
| riset | `openclaw-weather` | skill | bawaan | MIT | curl | - | - | 16 |

## Tool bawaan
| Tool | Peran subagen | Tingkat | Kartu |
|---|---|---|---|
| `about_me_update` | locked | - | - |
| `apply_patch` | selectable | write | ya |
| `ask_user_question` | locked | - | - |
| `browser_manage` | locked | write | ya |
| `calculate` | selectable | read | - |
| `capabilities_overview` | locked | - | - |
| `coding_agent` | locked | exec | ya |
| `complete_personal_reminder` | unlisted | - | - |
| `create_personal_reminder` | unlisted | - | - |
| `create_skill` | unlisted | - | - |
| `create_tool` | unlisted | - | - |
| `define_calculation` | locked | - | - |
| `delegate` | locked | - | - |
| `delete_personal_reminder` | unlisted | - | - |
| `delete_skill` | unlisted | - | - |
| `delete_tool` | unlisted | - | - |
| `dispatch_action` | locked | - | - |
| `edit` | selectable | write | ya |
| `execute_code` | locked | exec | ya |
| `find_skill` | unlisted | - | - |
| `get_personal_reminder` | unlisted | - | - |
| `list_dir` | selectable | read | - |
| `list_personal_reminders` | unlisted | - | - |
| `list_tools` | unlisted | - | - |
| `mcp` | reserved | - | - |
| `mcp_call` | reserved | exec | ya |
| `memory_save` | selectable | write | - |
| `memory_search` | selectable | read | - |
| `move_files` | locked | write | ya |
| `open_file` | locked | - | - |
| `plugins_list` | locked | - | - |
| `process_manage` | unlisted | read | - |
| `propose_skill` | locked | - | - |
| `read_file` | selectable | read | - |
| `read_shell_output` | unlisted | read | - |
| `render_*` | locked | - | - |
| `report_skill_outcome` | locked | - | - |
| `run_shell` | selectable | exec | ya |
| `run_skill_script` | unlisted | - | - |
| `run_tool` | unlisted | - | - |
| `schedule_manage` | locked | write | ya |
| `search_files` | selectable | read | - |
| `send_message` | locked | network | ya |
| `session_search` | selectable | read | - |
| `skill_requests` | unlisted | - | - |
| `text_to_speech` | unlisted | read | - |
| `todo` | locked | - | - |
| `tool_describe` | locked | - | - |
| `tool_search` | locked | - | - |
| `update_personal_reminder` | unlisted | - | - |
| `update_skill` | unlisted | - | - |
| `update_tool` | unlisted | - | - |
| `use_skill` | selectable | read | - |
| `vault_fill` | locked | exec | ya |
| `vault_list` | locked | - | - |
| `view_image` | unlisted | read | - |
| `web_extract` | unlisted | read | - |
| `web_search` | selectable | read | - |
| `write_file` | selectable | write | ya |

## Ringkasan skill yang mirip (Jaccard >= 0.5)
| A | B | Skor |
|---|---|---|
