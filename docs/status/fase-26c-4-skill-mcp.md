# Fase 26c.4: skill `requires.mcp` dan `needs_connection` dari subagen
- Status: berjalan
- Diperbarui: 2026-12-04 WIB (sesi 71c48f4a, Sonnet 5.5)
- Branch / worktree: fase-26c-4-skill-mcp di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-26c-4-skill-mcp-e87b27
- Langkah terakhir selesai: baca rencana dan ADR §13
- Langkah berikutnya: implementasi, uji offline dua shard, PR ke main
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-26c.md
- Bahan: docs/ARCHITECTURE.md §13
- Aturan khusus alur: jangan sentuh berkas milik 26c.1 (`gemini_client.py`, `resume_response.py`, `mcp_manager.py`, `tools_connect.py`, `chat_pipeline/helpers.py`, `resume_guard.py`) dan 26b.1 (`requirements*`, `providers/`, `key_pool.py`). Berhenti di PR.

## Catatan
- Acuan `store/subagents.py:8` di rencana sebenarnya `services/agent/subagents.py:8`.
- `subagent_runs.status` dibatasi CHECK SQLite. Tanpa migrasi: hasil ke main agent `status: needs_connection`, baris DB `needs_approval` dengan `error = 'needs_connection'`.
