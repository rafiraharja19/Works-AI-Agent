# P3.5 Info Git (baca)

- Nama sesi: `p3-5-info-git`
- Id sesi: `local_d70404f3-88e3-469e-9fbc-72cdedba6808`
- Dimulai: 2026-11-07T06:37:03.585Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p3-5-info-git-2a4a99`
- PR: [#311](https://github.com/rafiraharja19/Works-AI-Agent/pull/311) (MERGED)
- Aktivitas terakhir: 2026-11-07T07:20:30.842Z
- Diarsipkan: tidak

## Brief

Sub-phase **3.5 — Info Git (K16, baca saja)** (spesifikasi: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §3.5).

**Berkas:** `worktrees.py` (pakai `inspect_repo`, `current_branch`, `list_worktrees` yang sudah ada), router baru, prompt sistem/konteks agen, tes dengan repo git sementara.

**Logika:**
1. Ambil folder kerja percakapan. Bila bukan repo: `null`.
2. Kumpulkan:
   - `branch` (atau `detached@<sha7>`);
   - `is_worktree` (`git rev-parse --git-common-dir` ≠ `--git-dir`);
   - `repo` dari `remote.origin.url`, hanya bila host github.com; format `owner/name`; URL dengan kredensial dibersihkan (kredensial tidak pernah keluar di API/log);
   - `branches` (lokal, maks 50);
   - `worktrees`.
3. Timeout tiap perintah git 3 detik. Cache 10 detik per folder. Git dipanggil dengan argumen list, tanpa shell.
4. API: `GET /api/conversations/{id}/git`.
5. Konteks agen: satu baris `Git: <owner/repo> @ <branch> (worktree)` ditambahkan ke konteks lingkungan bila ada.

**Selesai bila:** tes repo biasa, worktree, detached, bukan repo, remote non-GitHub, dan URL berkredensial; `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` = 0 gagal (buat venv worktree bila belum ada). DB nyata tidak pernah disentuh.

**Titik berhenti:** tugas lebih besar dari brief, atau butuh menulis ke repo (itu 3.6) → berhenti, tanya main chat.

**Aturan:**
- `git fetch origin`; branch worktree ini dari `origin/main`. Python LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.
- PR ke `main`; badan PR bagian **Status**: hasil uji (perintah + angka), beda tersisa, berkas di luar brief.
- **Jangan** ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge sendiri, jangan pantau CI dengan loop. Konflik: merge `origin/main` biasa.
- Jangan push ke main; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite) di D:\VSCode\Works-AI-Agent. Fase 14b, rencana perbaikan pasca-audit (docs/design/rencana-perbaikan-pasca-audit-14b.md), gelombang 3 batch 3A, lajur backend. Keputusan pemilik K16: kartu Environment menampilkan branch + worktree + repo GitHub dari folder kerja percakapan; nanti bisa ganti branch/worktree (3.6) dan status PR lewat MCP GitHub (3.7) — keduanya bukan bagian sesi ini. Folder kerja per percakapan sudah ada (3.1, PR 295, `get_work_folder`). Main chat (Opus) mengorkestrasi dan merge. Jawab dalam Bahasa Indonesia.
