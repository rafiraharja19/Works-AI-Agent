# 14b 5.7b Desain backend: pindahkan giliran berjalan ke latar

- Nama sesi: `p5-7b-desain-bg-giliran`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-7b-desain-bg-giliran`
- Batch: 4B lajur S (sisipan; PR 344 ditahan)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.7b: audit + dokumen desain** untuk varian B "Run in background" yang dipilih pemilik (mockup PR 345). **Hanya dokumen; tanpa kode produksi.** Keputusan arsitektur diputuskan pemilik, jadi sesi ini berhenti dengan opsi.

Perilaku yang diminta (mockup seksi `side-chat`, keadaan `bg-b1-menu`, `bg-b2-sesudah`, `bg-b3-tanpa-giliran`): item menu ⋯ "Run in background" memindahkan giliran chat yang **sedang berjalan** di percakapan aktif ke run latar tanpa dialog. Giliran tetap berjalan, dan hasilnya tetap masuk ke percakapan yang sama. Toast "Moved to background" muncul, dan kartu Background tasks di rail memuat chat ini. Bila tidak ada giliran berjalan, item nonaktif dengan tooltip.

Langkah awal: `git fetch origin`, reset branch ke `origin/main`. Baca `CLAUDE.md`, `docs/ARCHITECTURE.md` (bagian run/stream/background), `gh pr view 345` (bagian Hal terbuka) dan PNG `docs/status/uji-14b/p5-7a/side-chat-bg-b*` di branch PR 345 (`git fetch origin pull/345/head:pr345`).

**Yang diaudit** (pakai `graphify query` / `zvec_grep_search` dulu, sesuai `CLAUDE.md`):
- alur stream chat (`services/agent/chat_pipeline/stream_response.py`, rute `/api/chat/stream`), dan apa yang terjadi bila klien memutus stream di tengah giliran;
- run latar (`run_manager`, `POST /api/background`, `/bg` di `apps/ui/src/routes/chat.tsx`, `apps/ui/src/lib/bg-command.ts`), notifikasi dan Inbox;
- sumber kebenaran "giliran sedang berjalan" untuk percakapan (state UI dan/atau backend);
- kartu Background tasks di rail (`apps/ui/src/components/inspector/`).

**Keluaran:** `docs/design/rencana-5-7b-bg-giliran.md` berisi:
1. Peta alur sekarang (berkas:baris).
2. 2–3 opsi desain, mis. (a) giliran sudah berjalan sebagai run terpisah dari koneksi stream, lalu "pindah ke latar" hanya melepas UI; (b) endpoint baru yang mengalihkan giliran aktif ke `run_manager`; (c) alternatif lain yang ditemukan. Tiap opsi memuat: berkas yang berubah, migrasi (ya/tidak), risiko (kehilangan output, giliran ganda, persetujuan tool yang sedang menunggu), dan uji yang dibutuhkan.
3. Rekomendasi beserta alasannya.
4. Pecahan irisan implementasi (backend, UI 5.7 PR 344), masing-masing dengan berkas dan kriteria selesai.

**Uji:** `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti:** setelah dokumen di-push dan PR dibuka. Berhenti juga bila audit menemukan bahwa varian B tidak mungkin tanpa mengubah keputusan arsitektur besar (tulis di dokumen).

**Aturan:**
- Jangan ubah kode produksi atau tes.
- Jangan sentuh DB nyata.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: opsi, rekomendasi, pertanyaan untuk pemilik. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`. Jangan merge. Jangan memantau CI dengan loop.
- Lapor: nomor PR, rekomendasi, pertanyaan untuk pemilik.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, batch 4B. Untuk 5.7 (menu ⋯, PR 344), pemilik memilih varian B "Run in background" (PR 345 mockup): pindahkan giliran yang sedang berjalan ke latar, bukan dialog tugas baru. Backend saat ini hanya punya `POST /api/background`, yang membuat percakapan baru dari instruksi. Keputusan arsitektur ada di tangan pemilik. Main chat (Opus) mengorkestrasi. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-09 — keputusan pemilik (PR 346)
1. Opsi A (`POST /api/background/adopt`). `MAX_ACTIVE` tetap 3, dibagi dengan `/bg`.
2. Kind `bg` dipakai ulang, tanpa migrasi.
3. Membuka ulang percakapan yang gilirannya masih di latar: **menyambung otomatis** seperti perilaku sekarang (bukan rekomendasi dokumen).
4. Mengirim pesan baru selagi giliran berjalan di latar: ditolak (409 `conversation_busy`).
Sesi diminta menulis keputusan ini di dokumen desain dan menyesuaikan irisan S1–S5.
