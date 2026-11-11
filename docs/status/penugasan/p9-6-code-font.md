# 14b 9.6 Code font dan Code font size

- Nama sesi: `p9-6-code-font`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-6-code-font`
- Batch: P9 jalur A
- PR: (belum)

## Brief

Kerjakan sub-phase **9.6 Code font dan Code font size (14b.21e)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Pastikan PR 412 (9.5) sudah di main; bila belum, `git merge origin/claude/youthful-keller-fb746a` (berkas `styles.css`/`appearance-section.tsx` sama) dan catat di PR. Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.6** di §11, §3–§7, §12 keputusan pemilik 2026-11-11;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md`;
- mockup `appearance-kode` (baris Code font, Code font size 13 px), `appearance-font-salah` (galat, fallback), dan dropdown Code font size dari 9.5a (PR 400);
- pola 9.2–9.5: `apps/desktop/test/ui-sweep-scenarios.mjs`, `docs/status/uji-14b/p9-5/`.

Jalur A berurutan; 9.7 (Shiki) menyusul.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).
- Sapuan `code-size` sesuai rencana (blok kode lebar tidak meluap pada 16 px), terang + gelap; screenshot berdampingan dengan mockup di `docs/status/uji-14b/p9-6/`.

**Titik berhenti:** seperti di `docs/design/rencana-14b-21.md` untuk 9.6, ditambah: butuh font yang diunduh/dibundel; butuh migrasi; keputusan visual yang tidak diatur mockup; berkas jauh melebihi daftar. Berhenti dan lapor ke main chat.

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.1–9.4 sudah merge, 9.5 (PR 412) menunggu CI. 9.6 Code font + ukuran, lalu 9.7 Shiki. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
