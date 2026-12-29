# 31e.6: aturan ringkas `lean`

**Keadaan (2026-12-29): kode dan tes selesai, di-push. Dokumen dan PR belum. Berhenti karena batas 2 kali compact.**

Cabang `fase-31e-6-lean` (dari `origin/main` 5acad0094). Dispatch `task_4d4eecf1780f`. Sumber: `docs/design/rencana-agent-context.md` §4.2 sampai §4.4, §4.8, §2.3, §6 baris 31e.6, Lampiran A.

## Selesai

- Pilihan `context_profile`: env `AI_CONTEXT_PROFILE` (`classic` bawaan, `lean`). Belum ada tampilan.
- `agent_context/rules/`: `core/` (entry, answer, act, find), `styles/` (short, balanced, detailed), `modes/` (plan, side-chat, first-chat), `language/fixed.md`.
- `assembler.assemble_lean`: bagian tetap dulu, lalu bagian berubah. `subagents.py` menambah `core/` pada `lean`.
- Bahasa jawaban: `account_memory.response_language()`.
- Tes `test_agent_context_lean.py` dan rekaman `evaluation/prompt_recording_lean_31e6.json.gz`.

## Keputusan

- Batas `core/` 400 → 600 token: disetujui pemilik 2026-12-29, termasuk `find.md`. Sekarang 567 (taksiran `estimate_tokens`). Tokenizer o200k tidak tersedia tanpa memasang paket, jadi tidak diukur.
- `core/find.md` dihitung dalam batas, tetapi belum dikirim sampai 31e.7.
- Satu kalimat Lampiran A diubah: pembuka aturan topik berisiko di `core/answer.md`, karena kini selalu dikirim.
- `lean` hanya mengubah teks prompt. Tool dan gerbang sama seperti `classic`. `response_plan` tetap ada dengan `depth_policy="lean"`: cek bentuk khusus `rich` dan perbaikan conformance mati, `completion_checks` dan `explicit_limits` tetap.

## Ukuran prompt (karakter / taksiran token, keluaran `build_prompt`)

| Kasus | `classic` | `lean` |
|---|---|---|
| "halo" | 20023 / 5721 | 1997 / 571 |
| pertanyaan biasa | 27084 / 7739 | 1997 / 571 |
| chat dengan berkas | 22622 / 6464 | 2965 / 848 |
| Bot, ingatan penuh | 29912 / 8547 | 12279 / 3509 |

Blok yang dikumpulkan `turn/compose.py` (proyek, persona, dan lain-lain) tidak ikut diukur.

## Tes (lokal, semua lulus)

`test_agent_context` 95 (termasuk rekaman `classic` 31e.4 byte demi byte), `test_chat_turn_recording` 2 (tanpa rekam ulang), `test_import_cycles` 3, `test_repo_hygiene` 10, `test_tool_permission_matrix` 1, `test_account_memory` 32, `test_subagent` 112, `test_side_chat` 18, `test_prompt` 98, `test_response` 143, `test_route_inventory` 3, `test_bot_memory` 12, `test_docs_sync` 4, `test_usage` 40, `test_prompt_layers` 17, `test_b3_data` 26, `test_auto_compaction` 15, `test_local_models` 55, `test_tool_activity` 11, `test_stream` 17. Suite penuh belum dijalankan (CI).

## Sisa

1. `rencana-agent-context.md` §4.4: batas `core/` 600, keputusan 2026-12-29.
2. `docs/contracts/agent-context.md`: aturan 5 (600, tanggal); aturan 4, 5, 15, 20 ditandai berlaku untuk `lean`.
3. `services/agent/docs/prompt-engineering.md` dan `code-map.md`.
4. `docs/PLAN.md` dan `docs/status/agent-context.md`: 31e.5 merge #1187 dan #1191; 31e.9b bagian A merge #1189; bagian B berjalan.
5. Ulangi `test_docs_sync`, `test_repo_hygiene`, `test_agent_context`.
6. PR ke `main` tanpa 🔒, kawal sampai `ci-ok` hijau, jangan merge. Belum diperiksa apakah CI meminta modul tes baru didaftarkan.
