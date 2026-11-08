# P0.5 Lembar spesifikasi mockup

- Nama sesi: `p0-5-mockup-spec`
- Id sesi: `local_4ee54135-b1c1-4a20-a5f5-c213f1811d6e`
- Dimulai: 2026-11-07T15:45:11.669Z
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p0-5-mockup-spec-4d6e95`
- PR: [#312](https://github.com/rafiraharja19/Works-AI-Agent/pull/312) (MERGED)
- Aktivitas terakhir: 2026-11-07T15:49:23.124Z
- Diarsipkan: tidak

## Brief

Sub-phase **0.5 — Lembar spesifikasi mockup** (spesifikasi: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §0.5).

**Berkas:**
- `scripts/mockup-spec.mjs` (baru, Node tanpa dependensi baru);
- `docs/design/mockup-14b-spec/<id-seksi>.md` (hasil skrip, di-commit);
- tes kecil determinisme (lokasi mengikuti pola tes skrip yang sudah ada; catat di PR).

**Logika:**
1. Baca `docs/design/mockup-14b.html`.
2. Untuk tiap `<section id>`, dekode `srcdoc` iframe-nya (entitas HTML).
3. Ambil isi `<style>`, buang blok `:root` bersama (token yang sama di semua seksi; tulis sekali ke `docs/design/mockup-14b-spec/_root.md`).
4. Ambil markup `<body>` sampai `<script>` pertama, dan fungsi render keadaan (isi `<script>` yang mengatur tombol `.ctl`/keadaan).
5. Tulis satu berkas md per seksi: judul = id seksi, daftar keadaan (`.ctl`), lalu blok kode ```css dan ```html (dan ```js untuk fungsi render keadaan).

**Selesai bila:**
- satu berkas per seksi terbentuk (rencana menyebut 12 seksi; bila jumlah seksi sekarang berbeda karena 0.3/0.4 menambah seksi, ikuti jumlah nyata dan catat di PR);
- menjalankan skrip dua kali memberi hasil identik (tes membandingkan hash);
- tidak mengubah `mockup-14b.html`.

**Aturan:**
- `git fetch origin`; branch worktree ini dari `origin/main`.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.
- PR ke `main`; badan PR bagian **Status**: perintah + hasil uji, jumlah berkas, beda dengan rencana.
- **Jangan** ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge sendiri, jangan pantau CI dengan loop. Lapor setelah push. Konflik: merge `origin/main` biasa.
- Tugas lebih besar dari brief → berhenti, tanya main chat.
- Jangan push ke main; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite) di D:\VSCode\Works-AI-Agent. Fase 14b, rencana perbaikan pasca-audit (docs/design/rencana-perbaikan-pasca-audit-14b.md), gelombang 3 batch 3B (docs/design/rencana-gelombang-3-pasca-audit.md). Mockup docs/design/mockup-14b.html adalah sumber kebenaran visual; 0.2, 0.3 dan 0.4 sudah disetujui pemilik dan di-merge. Lembar spesifikasi dipakai semua brief UI berikutnya (4.1, 3.9, P5 dst.) supaya sesi tidak menebak CSS/markup. Main chat (Opus) mengorkestrasi dan merge. Jawab dalam Bahasa Indonesia.
