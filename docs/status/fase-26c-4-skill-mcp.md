# Fase 26c.4: skill `requires.mcp` dan `needs_connection` dari subagen
- Status: berjalan
- Diperbarui: 2026-12-04 WIB (sesi 71c48f4a, Sonnet 5.5)
- Branch / worktree: fase-26c-4-skill-mcp di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-26c-4-skill-mcp-e87b27
- Langkah terakhir selesai: implementasi; uji offline shard 1/2 (2957 uji) dan 2/2 (2672 uji): 0 gagal; PR ke main dibuka
- Langkah berikutnya: ci-ok hijau, lalu menunggu merge (izin pemilik)
- Menunggu: izin merge pemilik
- Rencana disetujui: docs/design/rencana-fase-26c.md
- Bahan: docs/ARCHITECTURE.md §13
- Aturan khusus alur: jangan sentuh berkas milik 26c.1 (`gemini_client.py`, `resume_response.py`, `mcp_manager.py`, `tools_connect.py`, `chat_pipeline/helpers.py`, `resume_guard.py`) dan 26b.1 (`requirements*`, `providers/`, `key_pool.py`). Berhenti di PR.

## Catatan
- Acuan `store/subagents.py:8` di rencana sebenarnya `services/agent/subagents.py:8`.
- `subagent_runs.status` dibatasi CHECK SQLite. Tanpa migrasi: hasil ke main agent `status: needs_connection`, baris DB `needs_approval` dengan `error = 'needs_connection'`.
- Logika subagen ada di `subagents.py`; `store/subagents.py` tidak diubah.
- Belum ditangani: tool MCP yang dicentang pada profil dari server terputus masih dibuang diam-diam oleh `effective_tools`.
