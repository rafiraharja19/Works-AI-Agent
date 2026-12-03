# Fase 26c.1: backend `request_connection`
- Status: dihentikan setelah 2 kali compact; sisa perlu sesi baru
- Diperbarui: 2026-12-04 WIB (sesi 26c.1, Sonnet)
- Branch / worktree: `claude/fase-26c-1-backend-8ffc50` di `D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-26-6-audit-lanjut-abe0cb`
- Langkah terakhir selesai: draf `services/agent/tools_connect.py` (WIP: belum diimpor di mana pun, belum diuji, memanggil fungsi yang belum ada)
- Langkah berikutnya: sambungan di bawah, uji offline, kontrak payload, PR
- Menunggu: main chat memecah sisa pekerjaan; satu pertanyaan `web-remote` di bawah
- Rencana disetujui: `docs/design/rencana-fase-26c.md`, `docs/ARCHITECTURE.md` §13
- Aturan khusus alur: jangan sentuh `requirements*`, `providers/`, `key_pool.py`, `provider_router.py` (26b.1) serta `skill_requirements.py`, `skills_store.py`, `store/subagents.py` (26c.4); `approve`/`install` = 26c.2; di `gemini_client.py` hanya cabang approval/resume; berhenti di PR

## Sisa sambungan (belum ada satu pun yang diterapkan)
Semua jalur relatif `services/agent/`.

| Berkas | Perubahan |
|---|---|
| `mcp_manager.py` | fungsi modul `missing_env(server) -> list[str]` (hanya stdio; nama dari `_stdio_env(server)[1]`); `status()` (±490) memuat `missing_env` dari baris segar `mcp_store.get(sid)`, di luar lock; metode `tools_of(id)` (nama terdeklarasi dari `_registry`), `forget_attempt(id)` (kosongkan `flow` koneksi yang tidak tersambung), `failure(id, sign_in=)` (lihat "Kode gagal") |
| `store/mcp.py` | `valid_id(id)` memakai regex `_ID` |
| `tools_capabilities.py` `_mcp()` | tambah `missing_env` untuk semua server terpasang |
| `chat_pipeline/helpers.py` | impor `CONNECT_TOOL_NAMES, dispatch`; tambah `request_connection` di tuple `tool_has_own_approval` (±84); cabang di `_dispatch_any_tool_call` |
| `resume_guard.py:13` | kecualikan juga `request_connection` |
| `gemini_client.py` ±1199 | cabang `request_connection`: `tools_connect.resolve(approval)`, `action_done = bool(result.get("connected"))` |
| `chat_pipeline/resume_response.py` | impor; kecualikan di ±93; di cabang `waiting_item` (±198) `allow_once` bila `tools_connect.is_connected(approval)`, selain itu `deny` |
| `capabilities.py` | bendera seperti `secret_request` (±57, ±79, ±140) menambahkan `CONNECT_TOOL` |
| `plan_mode.py` | `request_connection` masuk `BLOCKED_NAMES` |
| `approval_card.py` | `KIND_CONNECT = "connect"` masuk `KINDS` |
| `schemas.py` | `"connect"` di `kind`; model `AskUserQuestionConnect` (server, name, host, state, missing_env) sebagai field `connect`; periksa apakah tipe UI atau uji kontrak digenerate dari skema |
| `ask_user_args.py:71` | `"connect"` masuk `_SYSTEM_ITEM_KEYS` agar model tidak bisa memalsukan |
| `pending_tool_calls.py` `_copy_card_metadata` | salin `connect` (hanya lima kunci) bila `kind == "connect"` |
| `tool_activity.py` `target_for` | `mcp:<id>` hanya bila id sah |
| `docs/code-map.md`, `docs/tools-and-permissions.md`, `docs/api-endpoints.md` | satu baris seperti `request_secret` |

## Keputusan rancangan (sudah tercermin di draf)
- Urutan keadaan: `pending` → `approve`; status selain `approved` → galat `connector_disabled`; env kosong → `missing_env` (mendahului `connected`, karena proses stdio tetap jalan tanpa kunci); tersambung → `connected`; `command_changed`/`tools_changed` → `approve`; OAuth tanpa token atau `needs_sign_in` → `sign_in`; sisanya → galat `connect_failed`. Tidak terpasang: ada di katalog → `install`, selain itu `unknown_server`.
- `approve`/`install` → `not_supported_yet`. Kanal non-desktop → `connect_needs_desktop`.
- Nama kartu: id tanpa tanda hubung, huruf kapital awal. Host: hostname (http); pemilik repo bila perintah cocok katalog; selain itu paket atau nama perintah.
- Audit: hanya nama server dan keadaan/hasil.
- Kode gagal saat resume: tanpa percobaan gagal → `cancelled`; `flow.result` berisi exception → `failed:sign_in_denied`; future dibatalkan, flow kedaluwarsa, atau error `timeout` pada flow → `failed:sign_in_timeout`; lainnya → `failed:connect_failed`. Perlu diverifikasi dengan uji: apakah `asyncio.wait_for` di `mcp_oauth.callback_handler` (±187-195) memang membatalkan future. `key_not_saved` tampaknya hanya terlihat di UI.

## Pertanyaan terbuka
`DESKTOP_CHANNELS` mengikuti `request_secret` (`desktop`, `web-remote`), tetapi `services/agent/docs/remote.md:10` menyatakan pengelolaan MCP tidak tersedia dari remote, sehingga kartu Connect di sana tidak bisa ditindaklanjuti. Usul konservatif: `desktop` saja. Membuka endpoint MCP untuk remote adalah keputusan keamanan di luar §13.

## Usul pemecahan sisa
1. `mcp_manager`, `store/mcp.py`, `tools_capabilities`, tinjau draf `tools_connect.py`, plumbing payload, `test_tools_connect.py` (keadaan, tidak dikenal, subagen, tanpa nilai env).
2. Jeda dan resume, kode gagal, uji e2e (pola `test_tools_secret.py`), dua shard `run_offline_tests.py`, bagian "Kontrak payload 26c.1" di rencana, dokumen, PR.
