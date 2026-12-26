# 31e.3 🔒: satu tabel tool (T3)

Status (2026-12-26): **serah terima, belum selesai.** Sesi berhenti karena batas 2 kali compact. Belum ada PR, jadi CI belum berjalan. Cabang: `fase-31e-3-tabel-tool` (sudah berisi `origin/main` setelah #1179).

Sumber: baris 31e.3 di §6, T3 di §2.2, dan §4.5 pada `docs/design/rencana-agent-context.md`; aturan 7 di `docs/contracts/agent-context.md`. Keputusan izin tidak boleh berubah sedikit pun.

## Sudah selesai
- Matriks keputusan direkam dari kode lama sebelum kode produksi diubah (commit `edc61e970`): `services/agent/test_tool_permission_matrix.py` + `fixtures/tool_permission_matrix.json`, 38.688 sel, 312 konteks. Jangan rekam ulang (`WORKS_RECORD_MATRIX=1`) untuk menutupi perbedaan.
- Tabel `_ROWS` di `tool_registry.py`. Semua kolom dan tanda (`marked(...)`) untuk daftar yang belum diturunkan **sudah terisi**.
- Sudah diturunkan dari tabel: rantai pengarah dan kartu di `chat_pipeline/helpers.py`, `plan_mode.py`, `auto_mode.py`, `smart_approval.py`, `approval_policy.py`, `job_envelope.py`.
- `test_tool_table.py`: tabel cocok dengan modul, tiap handler punya pengarah, nama tak dikenal ditolak, dan pindai AST untuk daftar nama tool di luar tabel.

## Sisa pekerjaan
1. Turunkan, lalu jalankan matriks setelah tiap kelompok:

| Berkas | Daftar | Sumber di tabel |
|---|---|---|
| `tools_local.py` (hanya ganti rujukan) | `LOCAL_TOOL_NAMES` | `handler == "local"` |
| | `TIERS` | kolom `effect` |
| | `SECRET_READS` | `marked("secret_read")` |
| | `SECRET_ACTIONS` | kolom `secret` |
| | `OUTSIDE_TOOLS`, `OUTSIDE_ACTIONS` | kolom `outside` |
| | `OUTSIDE_WRITE_TOOLS` | `marked("outside_write")` |
| | `_TAINT_BLOCKED_TOOLS` | `marked("taint")` |
| | `_SIDE_WRITE_TOOLS` | `marked("side_write")` |
| `bot_policy.py` | `MCP_META_TOOLS`, `SKILL_SCOPED_TOOLS`, tuple di `allows_tool` | `mcp_meta`, `skill_scoped`, `bot_always` |
| | himpunan literal di `global_enabled_tools` | `marked("bot_global")` ditambah `RENDER_TOOL_NAMES` |
| `resume_guard.py` | tuple kartu isian | `marked("input_card")` |
| `tools_execute_code.py` | `RPC_TOOLS` | `marked("code_rpc")` |
| `bot_look_around.py` | `READ_TOOLS` | `marked("look_around")` |

2. Buat `test_tool_table.py` hijau. Sekarang satu tes **merah** (`test_no_other_module_keeps_its_own_permission_list`). Sisa temuannya, selain tabel di atas, adalah logika sebaris atau peta kata/fungsi, bukan daftar izin, sehingga perlu pengecualian beralasan: `approval_policy.py:27` (`RULE_TOOLS`), `chat_pipeline/helpers.py:158` (`_HANDLERS`), `bot_look_around.py:193,195`, `bot_policy.py:939`, `tools_local.py:402,458,540,1177,1230`. Pengecualian saat ini per berkas; pertimbangkan per baris atau per nama agar tidak menutupi daftar lain di berkas yang sama.
3. Bukti kepekaan matriks: ubah satu keputusan sementara, tes harus gagal, kembalikan.
4. Tes izin lama lulus tanpa diubah: `test_auto_mode`, `test_bot_policy`, `test_tools_local`, `test_subagent_*`, `test_tool_hooks`, `test_smart_approval`, `test_docs_sync`, `test_repo_hygiene`, `test_import_cycles`.
5. `securitymaxxing:diff` pada diff akhir.
6. Dokumen: aturan 7 kontrak menjadi `now` bila terpenuhi; `docs/tools-and-permissions.md`; `code-map.md`; `docs/PLAN.md` dan `docs/status/agent-context.md` (31e.0 merge #1178, 31e.2 merge #1179, 31e.1 berjalan menurut tugas).
7. PR ke `main` bertanda 🔒 menunggu pemilik, kawal `ci-ok`, jangan merge.

Jangan sentuh `stream_response.py`, `resume_response.py`, `document_export.py`, `table_export.py`, `providers/errors.py`, `store/*`. Jangan menaikkan angka di `import_cycle_baseline.json`.

## Hasil verifikasi sejauh ini (env offline)
- Matriks pada kode lama: rekam dan banding OK.
- Matriks setelah Plan/Auto/pintar (+ `test_plan_mode`): 13 tes OK.
- Matriks setelah persetujuan/amplop (+ `test_approval_policy`, `test_job_envelope`): 69 tes OK.
- Setelah merge `origin/main`: `test_import_cycles`, `test_tool_table`, `test_tool_inventory`, `test_tool_permission_matrix`: 17 tes, 1 gagal (pindai di atas, sesuai dugaan).
- Belum dijalankan: suite penuh, tes izin lain di butir 4, bukti kepekaan, `securitymaxxing:diff`, CI.

## Temuan (dicatat, tidak diperbaiki)
- Nama tak dikenal jatuh ke pengarah pengingat dan dijawab `Unknown tool` (ditolak). Perilaku lama dipertahankan.
- `propose_plan`, `send_to_main`, `request_secret`, `request_connection` adalah tool tetapi tidak ada di `BUILTIN_TOOL_NAMES`, sehingga nama itu bisa diambil tool buatan agen. Di tabel berperan `internal`.
- `generate_image` ada di daftar blokir Plan tetapi tidak dideklarasikan di mana pun. Barisnya dipertahankan.
- Sengaja tidak dipaksa ke tabel karena maknanya lain atau di luar wilayah: `approval_policy.RULE_TOOLS` (keluarga aturan), `store/tool_checkpoints.RETRYABLE` (tes memastikan sama dengan handler `local`), tuple di `resume_response.py`, `quality_gate.ACTION_TOOLS`, `learning.UNTRUSTED_SOURCE_TOOLS`, `skill_format.WORKS_TOOLS`, daftar subagen di `subagents.py`, label UI (`tool_activity`, `live_cards`), templat Bot, set deklarasi `X_TOOL_NAMES`, `mcp_manager.META_TOOL_NAMES`.
