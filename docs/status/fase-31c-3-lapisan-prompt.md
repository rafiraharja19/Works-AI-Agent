# Fase 31c.3: lapisan prompt
- Status: ditahan
- Diperbarui: 2026-12-24 06:17 WIB (sesi eab0444b, claude-sonnet-5-6 effort high)
- Branch / worktree: fase-31c-3-lapisan-prompt di D:\Works-AI-Agent\fase-31c-3-lapisan-prompt
- Langkah terakhir selesai: langkah 1-7 tugas (kode + uji) sudah di-commit, sampai 5b0a8ca7
- Langkah berikutnya: suite luas, dokumen, merge origin/main, PR, kawal `ci-ok`
- Menunggu: main chat memecah sisa pekerjaan (batas 2 kali compact tercapai)
- Rencana disetujui: docs/design/adr-31c-konteks-prompt.md bagian 2.3
- Bahan: services/agent/test_prompt_layers.py
- Aturan khusus alur: backend saja, tanpa UI; jangan merge; jangan force push

## Sisa pekerjaan
1. Jalankan suite luas lagi (prompt, response_planner, quality_gate, schedule, bot_memory, personal, project_instructions, stream, resume, context). Terakhir penuh sesudah langkah 2: 1157 tes OK (skipped=1), 68 modul. Sesudah langkah 3-7 baru tes fokus.
2. Perbarui docs/PLAN.md, ADR bila perlu, dan berkas ini.
3. `git fetch`, merge origin/main (sudah maju: #1097, #1100), buka PR ke `main`, kawal `ci-ok`. Jangan merge.
4. Kirim `worker_done`.

Tes berjalan lewat pembungkus yang mengimpor `run_offline_tests` lebih dulu (memberi `WORKS_DATA_DIR` sementara dan env offline CI), lalu `unittest`. `unittest` polos menghasilkan banyak 403 palsu.

## Hasil verifikasi terakhir (5b0a8ca7)
`test_prompt_layers test_secret_redaction test_prompt_prefix test_prompt_cache test_bot_policy test_auto_compaction test_personal test_project_instructions test_bot_memory_isolation test_docs_sync test_repo_hygiene`: 141 tes OK. CR=0 pada berkas yang diubah.

## Panjang system prompt (karakter, harness)
| Kasus | Sebelum | Sesudah | Selisih |
|---|---|---|---|
| Chat biasa | 19144 | 20073 | +4,9% |
| Bot | 17370 | 17555 | +1,1% |
| Bot di bawah Team | 17393 | 17578 | +1,1% |
| Incognito | 15576 | 15925 | +2,2% |
| Resume | 19144 | 20073 | +4,9% |

Bot di harness tidak punya izin tool, jadi tanpa tabel. Tabel penuh dengan semua tool = 843 karakter.

## Wajib ditulis di PR
- Pengaruh ke mutu jawaban belum diukur (tanpa model nyata).
- `quality_gate.py` `_SOURCE_CLOCK_RE` sengaja tetap memuat `WIB|WITA|WIT`: itu deteksi jam di teks sumber; menghapusnya mengubah perilaku.
- Jalur resume tidak merakit ulang prompt; ia memakai `system_instruction` tersimpan.
- Tes pertama ditulis sesudah lebih dari 20 pemanggilan tool.
- Commit 8cb5dc7f ber-author "unknown"; dibiarkan (tanpa force push, merge secara squash).
- Langkah 4-7 masuk satu commit (5b0a8ca7), bukan satu per langkah.
