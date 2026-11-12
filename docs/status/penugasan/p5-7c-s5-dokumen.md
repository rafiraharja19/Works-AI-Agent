# 14b 5.7c S5 Dokumen alur Run in background

- Nama sesi: `p5-7c-s5-dokumen`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-7c-s5-dokumen`
- Batch: 4B lajur S (irisan terakhir 5.7b; S1–S4 sudah merge)
- PR: (belum)

## Brief

Kerjakan irisan **S5** dari `docs/design/rencana-5-7b-bg-giliran.md` (di `main`). Isinya hanya dokumen.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`, bagian "Keputusan pemilik" dan §2 di dokumen desain, dan bagian run/background di `docs/ARCHITECTURE.md`.

**Isi:**
- Di `docs/ARCHITECTURE.md` bagian run/background, catat ringkas (paragraf pendek dengan rujukan berkas):
  - alur adopsi: `POST /api/background/adopt` (`services/agent/background.py`, `routers/background.py`), kind `bg` tanpa migrasi, dan `source_conversation_id` = `conversation_id`;
  - penjaga 409 `conversation_busy` di `routers/chat_stream.py` (incognito dan side chat tidak dijaga; resume sengaja tidak dijaga);
  - keputusan pemilik bahwa percakapan yang dibuka ulang menyambung otomatis (`findLiveChatTask`/`reattachLiveTask`), dan `MAX_ACTIVE` 3 dibagi dengan `/bg`;
  - UI: `moveTurnToBackground()` (`apps/ui/src/lib/chat-store.ts`), item menu ⋯ tanpa dialog, toast kanan bawah, dan kartu "Moved turn".
- Verifikasi setiap rujukan berkas dan fungsi dengan grep sebelum menulis. Jangan menulis yang tidak ada di kode.
- Ikuti gaya dan bahasa `ARCHITECTURE.md` yang ada. Jangan menyalin dokumen desain utuh.

**Berkas:** `docs/ARCHITECTURE.md` saja. Ubah `services/agent/docs/api-endpoints.md` hanya bila entri adopt/busy ternyata belum ada (S1/S2 seharusnya sudah menambahkannya).

**Uji:** `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe services/agent/test_docs_sync.py`).

**Titik berhenti:** dokumen bertentangan dengan kode; lebih dari 2 berkas.

**Aturan:**
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status**, diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B. Fitur "Run in background" varian B sudah lengkap di `main`: S1 PR 348, S2 PR 347, S3 PR 351, S4 PR 344, mockup PR 345 dan 354, desain PR 346. S5 mencatatnya di dokumen arsitektur. Main chat (Opus) memantau dan merge. Balas bahasa Indonesia, ringkas.
