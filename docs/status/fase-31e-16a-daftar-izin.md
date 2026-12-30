# 31e.16a: daftar izin di luar tabel tool

**Keadaan (2026-12-30): kode, tes, dan dokumen selesai; PR ke `main`. Bertanda 🔒: jangan merge tanpa persetujuan pemilik.**

Cabang `fase-31e-16a-daftar-izin`. Dispatch `task_b19fcfb62dc6`.

## Keputusan per daftar

| Daftar | Keputusan |
|---|---|
| `tools_local.secret_targets` | Pindah: tanda `secret_elsewhere` |
| Penolakan asal bukan pemilik (`tools_memory`, `tools_skills`) | Pindah: tanda `owner_only` |
| `learning.UNTRUSTED_SOURCE_TOOLS` | Pindah: kolom `source` |
| `approval_policy.RULE_TOOLS`, `RuleBody.tool` | Tetap: nama keluarga aturan, `file` bukan tool |
| `cli_engine/live_cards._shown_whole` | Tetap: urusan tampilan kartu |
| `store/tool_checkpoints.RETRYABLE` | Tetap: lapisan `store`, di bawah tabel |

Daftar yang tetap punya tes di `test_tool_table.py`. Alasannya ada di `docs/contracts/agent-context.md`.

## Perubahan perilaku (dua perbaikan)

1. **Temuan, lubang izin.** Giliran dari webhook, email, atau jadwal bisa menjalankan `delete_skill` dan `delete_tool` tanpa kartu di Manual,
   Auto, dan Full access. Supervisor lalu menerapkannya tanpa persetujuan pemilik (`supervisor/skill_worker.py`). Sekarang keduanya `owner_only`
   dan dijawab `untrusted_origin`. Akibat: jadwal pemilik juga tidak bisa lagi menghapus skill atau tool. Matriks izin tidak berubah, karena
   penolakan ada di dalam dispatcher.
2. **Butir 2 dari 31e.8c1: bug nyata.** Sesudah kartu, part hasil memakai nama `approval["tool"]`. Untuk tool MCP, `dispatch_action`,
   `tool_gate`, dan `outside_access`, format Anthropic dan OpenAI memberi hasil itu id karangan, dan panggilan aslinya mendapat hasil tiruan.
   Sekarang nama hasil diambil dari riwayat panggilan saat lanjutan (`resume_agentic_stream`), tanpa field state baru, jadi status jeda lama ikut
   benar. Dibuktikan lewat konversi format; tidak ada panggilan ke penyedia sungguhan.

## Tidak diubah (dilihat, tidak memblokir)

`create_tool`, `update_tool`, `run_tool`, `run_skill_script`, dan `report_skill_outcome` tidak ditolak untuk asal bukan pemilik. `create_tool` dan
`update_tool` hanya menulis permintaan yang menunggu persetujuan pemilik. `run_tool`, `run_skill_script`, dan `report_skill_outcome` tidak
diperiksa di slice ini.

## Verifikasi lokal

`run_offline_tests.py -k` per modul, semua 0 gagal: `test_tool_table`, `test_tool_permission_matrix` (0 sel berubah), `test_skill`,
`test_tool_authoring`, `test_tool_runtime`, `test_tool_inventory`, `test_learning`, `test_memory`, `test_secret`, `test_bot_policy`,
`test_import_cycles`, `test_agent_context`, `test_approval`, `test_tool_hooks`, `test_gemini_recovery`, `resume`, `test_docs_sync`,
`test_repo_hygiene`, `test_chat_turn_recording`, `test_plan`, `test_cli_channel_cards`.

Tidak dijalankan: `test_gemini_client` (gagal impor di komputer ini, `google.genai.errors`); suite penuh diserahkan ke CI.
