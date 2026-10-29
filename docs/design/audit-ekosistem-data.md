# Data audit ekosistem (dibangkitkan, tanggal acuan 2026-10-30)

Tool bawaan 58, skill 0, server MCP 0, plugin 0, baris katalog 0.

## Temuan otomatis

| Jenis | Item | Rincian | Keputusan (pemilik) |
|---|---|---|---|
| dikecualikan_dengan_alasan | memory_save | tingkat write tanpa kartu: catatan memori agent ditinjau di Knowledge > Memory dan diblokir di mode Plan (docs/tools-and-permissions.md) |  |
| tidak_pernah_dipakai | apply_patch | tool berefek samping tanpa catatan audit dalam 90 hari |  |
| tidak_pernah_dipakai | browser_manage | tool berefek samping tanpa catatan audit dalam 90 hari |  |
| tidak_pernah_dipakai | coding_agent | tool berefek samping tanpa catatan audit dalam 90 hari |  |
| tidak_pernah_dipakai | execute_code | tool berefek samping tanpa catatan audit dalam 90 hari |  |
| tidak_pernah_dipakai | schedule_manage | tool berefek samping tanpa catatan audit dalam 90 hari |  |
| tidak_pernah_dipakai | send_message | tool berefek samping tanpa catatan audit dalam 90 hari |  |
| tidak_pernah_dipakai | vault_fill | tool berefek samping tanpa catatan audit dalam 90 hari |  |

## Skill

_Kosong._

## Tool bawaan

| Nama | Peran subagen | Tingkat | Kartu | Pemakaian 90 hari | Terakhir |
|---|---|---|---|---|---|
| about_me_update | locked | - | tidak | 0 | - |
| apply_patch | selectable | write | ya | 0 | - |
| ask_user_question | locked | - | tidak | 0 | - |
| browser_manage | locked | write | ya | 0 | - |
| calculate | selectable | read | tidak | 0 | - |
| coding_agent | locked | exec | ya | 0 | - |
| complete_personal_reminder | unlisted | - | tidak | 0 | - |
| create_personal_reminder | unlisted | - | tidak | 0 | - |
| create_skill | unlisted | - | tidak | 0 | - |
| create_tool | unlisted | - | tidak | 1 | 2026-10-22 |
| define_calculation | locked | - | tidak | 0 | - |
| delegate | locked | - | tidak | 0 | - |
| delete_personal_reminder | unlisted | - | tidak | 0 | - |
| delete_skill | unlisted | - | tidak | 0 | - |
| delete_tool | unlisted | - | tidak | 0 | - |
| dispatch_action | locked | - | tidak | 0 | - |
| edit | selectable | write | ya | 3 | 2026-10-27 |
| execute_code | locked | exec | ya | 0 | - |
| find_skill | unlisted | - | tidak | 0 | - |
| get_personal_reminder | unlisted | - | tidak | 0 | - |
| list_dir | selectable | read | tidak | 5 | 2026-10-29 |
| list_personal_reminders | unlisted | - | tidak | 0 | - |
| list_tools | unlisted | - | tidak | 0 | - |
| mcp | reserved | - | tidak | 0 | - |
| mcp_call | reserved | exec | ya | 0 | - |
| memory_save | selectable | write | tidak | 1 | 2026-10-27 |
| memory_search | selectable | read | tidak | 0 | - |
| move_files | locked | write | ya | 7 | 2026-10-29 |
| open_file | locked | - | tidak | 0 | - |
| plugins_list | locked | - | tidak | 0 | - |
| process_manage | unlisted | read | tidak | 0 | - |
| propose_skill | locked | - | tidak | 0 | - |
| read_file | selectable | read | tidak | 1 | 2026-10-27 |
| read_shell_output | unlisted | read | tidak | 0 | - |
| render_* | locked | - | tidak | 0 | - |
| report_skill_outcome | locked | - | tidak | 0 | - |
| run_shell | selectable | exec | ya | 18 | 2026-10-28 |
| run_skill_script | unlisted | - | tidak | 0 | - |
| run_tool | unlisted | - | tidak | 0 | - |
| schedule_manage | locked | write | ya | 0 | - |
| search_files | selectable | read | tidak | 2 | 2026-10-27 |
| send_message | locked | network | ya | 0 | - |
| session_search | selectable | read | tidak | 0 | - |
| skill_requests | unlisted | - | tidak | 0 | - |
| text_to_speech | unlisted | read | tidak | 0 | - |
| todo | locked | - | tidak | 0 | - |
| tool_describe | locked | - | tidak | 0 | - |
| tool_search | locked | - | tidak | 0 | - |
| update_personal_reminder | unlisted | - | tidak | 0 | - |
| update_skill | unlisted | - | tidak | 0 | - |
| update_tool | unlisted | - | tidak | 0 | - |
| use_skill | selectable | read | tidak | 0 | - |
| vault_fill | locked | exec | ya | 0 | - |
| vault_list | locked | - | tidak | 0 | - |
| view_image | unlisted | read | tidak | 0 | - |
| web_extract | unlisted | read | tidak | 0 | - |
| web_search | selectable | read | tidak | 0 | - |
| write_file | selectable | write | ya | 6 | 2026-10-27 |

## Server MCP

_Kosong._

## Plugin

_Kosong._

## Katalog

_Kosong._

## Katalog terkurasi (manifes)

| Id | Jenis | Lisensi | Tier | Windows | Commit | Prasyarat | Profil disarankan | Status |
|---|---|---|---|---|---|---|---|---|
| google-workspace | mcp | MIT | 1 | needs_bins | 0801afb | uvx, GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET | - | belum dipasang |
| openclaw-skill-creator | skill | MIT | 1 | ok | 745279f | - | - | belum dipasang |
| openclaw-weather | skill | MIT | 1 | ok | 745279f | curl | peneliti | belum dipasang |

## Rahasia (hanya status, tanpa nilai)

| Nama | Terisi | Jumlah |
|---|---|---|
| anthropic_api_key | tidak | - |
| claude_code_oauth_token | ya | - |
| gemini_api_key | ya | - |
| gmail_oauth_client_id | tidak | - |
| gmail_oauth_client_secret | tidak | - |
| gmail_refresh_token | tidak | - |
| groq_api_key | ya | - |
| tavily_api_key | ya | - |
| telegram_bot_token | ya | - |
| mcp_env_* (per server/skill) | tidak | 0 |
| skill_env_* (per server/skill) | tidak | 0 |

## Biaya token (deskripsi skill di prompt)

_Kosong._
