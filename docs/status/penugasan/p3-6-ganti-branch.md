# P3.6 Ganti branch dan worktree

- Nama sesi: `p3-6-ganti-branch`
- Id sesi: `local_24e30148-6154-480d-9309-027a353a420f`
- Dimulai: 2026-11-07T23:42:39.476Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p3-6-ganti-branch-df13fc`
- PR: [#317](https://github.com/rafiraharja19/Works-AI-Agent/pull/317) (MERGED)
- Aktivitas terakhir: 2026-11-08T00:12:47.275Z
- Diarsipkan: tidak

## Brief

Sub-phase **3.6 — Ganti branch dan worktree** (spesifikasi: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §3.6).

**Berkas:** `worktrees.py` (fungsi baru), router 3.5 (yang sudah ada dari PR 311), tes dengan repo git sementara.

**Logika:**
- **Pilih worktree:** path harus ada di `list_worktrees` repo yang sama. Lalu `set_work_folder` (3.1). Invalidasi cache info Git folder itu.
- **Ganti branch:**
  1. Tolak bila ada giliran agen yang sedang berjalan di percakapan itu.
  2. `git status --porcelain`. Bila ada isi, tolak dengan pesan "Commit atau simpan perubahan dulu" (tanpa stash otomatis).
  3. Validasi nama branch dengan `git check-ref-format --branch` dan branch harus ada (lokal).
  4. `git switch -- <branch>` (argumen list, tanpa shell).
  5. Catat ke audit log yang sudah ada.
- Endpoint mengikuti pola router 3.5 (mis. `POST /api/conversations/{id}/git/switch` dan `POST .../git/worktree`); catat bentuk akhirnya di PR.

**Selesai bila:** tes bersih / kotor / sedang berjalan / nama jahat (`--force`, `../x`, `-b`, nama dengan spasi) / worktree dari repo lain ditolak; `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` = 0 gagal (buat venv worktree bila belum ada); bila rute baru mengubah `EXPECTED_CONTRACT_SHA256` di `test_route_inventory.py`, perbarui dan catat. DB nyata tidak pernah disentuh.

**Titik berhenti:** keputusan keamanan di luar rencana, atau perlu stash/reset otomatis → berhenti, tanya main chat.

**Aturan:**
- `git fetch origin`; branch worktree ini dari `origin/main`. Python LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.
- PR ke `main`; badan PR bagian **Status**: uji (perintah + angka), beda tersisa, berkas di luar brief.
- **Jangan** ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge sendiri, jangan pantau CI dengan loop. Lapor setelah push. Konflik: merge `origin/main` biasa.
- Jangan push ke main; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite) di D:\VSCode\Works-AI-Agent. Fase 14b, rencana perbaikan pasca-audit (docs/design/rencana-perbaikan-pasca-audit-14b.md), gelombang 3 batch 3B, lajur backend. Keputusan pemilik K16: kartu Environment menampilkan branch/worktree/repo dan pengguna bisa memilih branch atau worktree. Sudah merge: 3.1 folder kerja per percakapan (`set_work_folder`), 3.5 info Git baca-saja (PR 311: `GET /api/conversations/{id}/git`, `worktrees.py` dengan `inspect_repo`, `current_branch`, `list_worktrees`, timeout 3 dtk, cache 10 dtk). Main chat (Opus) mengorkestrasi dan merge. Jawab dalam Bahasa Indonesia.
