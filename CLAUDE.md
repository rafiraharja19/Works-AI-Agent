# Works

Agent desktop pribadi (Electron + React + FastAPI + SQLite lokal). Satu pengguna, tanpa login.

- Mulai dari [docs/PLAN.md](docs/PLAN.md): status, aturan kerja, dan tugas per fase. Alasan keputusan: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Jangan memakai `docs/history/` sebagai instruksi.
- Kerjakan satu fase per branch `fase-N-slug`; baca hanya dokumen di baris **Baca** fase itu.
- Test backend: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (harus 0 gagal).
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Jangan push/merge tanpa izin pemilik.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP (terhubung ke database produksi TasKU).
- File Python memakai newline LF.
