# 22.3-b Coding rules
- Status: PR dibuka, menunggu ci-ok dan izin merge pemilik
- Diperbarui: 2026-11-19 (sesi worktree, Sonnet)
- Branch / worktree: claude/fase-22-3b-coding-rules-b1b018 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22-3b-coding-rules-b1b018
- Langkah terakhir selesai: kode, tes (backend 4 berkas lulus; vitest 8 lulus; tsc bersih), Electron 54/54 (terang+gelap, 720/1280/1920, bukti docs/status/komparasi/bukti/22-3b/), atribusi, §11
- Langkah berikutnya: ci-ok hijau, lalu izin merge pemilik
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (baris 22.3-b)

## Catatan
- Sumber teks: Ponytail SHA `96608e078b2d` ada di cache plugin lokal (`installed_plugins.json` gitCommitSha cocok; LICENSE MIT identik dengan yang dicantumkan). Disalin ke `services/agent/catalog/coding_rules.json` (bagian umum + satu baris per level lite/full/ultra); baris "Active for the whole session…/Switch level `/ponytail`" dan front matter dibuang (khusus Claude Code).
- Pengaturan `coding_rules` disimpan sebagai `ui.coding_rules` lewat `/api/ui-settings` (bawaan `off`); tanpa migrasi.
- Prompt agen eksternal: `tools_coding_agent._prepare_start` memasang blok sebelum tugas (`coding_rules.wrap_task`), jadi kartu persetujuan menampilkan persis yang diterima agent. Batas `MAX_PROMPT_CHARS` diperiksa lagi atas gabungannya.
- Chat: `build_prompt(coding_rules_text=...)` menaruh blok di akhir bagian stabil (sebelum `CACHE_BOUNDARY`). `stream_response` mengisinya hanya bila `caps.local_tools` (tool tulis berkas tersedia) dan bukan side chat; `off` = string kosong = prompt byte-identik.
- Penyimpangan dari kolom Berkas: `prompt_modules.py` TIDAK disentuh (milik 22.3-c; pemasangan di bagian stabil perlu `prompt_builder.py`, bukan modul dinamis yang berada setelah batas cache). Berkas tambahan: `prompt_builder.py`, `chat_pipeline/stream_response.py`, `store/app_settings.py`.
- Kartu ditaruh di atas kartu Runs di pane Coding agents (pane ini dirombak 23-g).
- Tes: test_prompt_prefix (+3), test_prompt_cache (+1), test_coding_agent (+3), vitest external-agents-section (+1).
