# 14b 9.5 Interface font, Response font, Motion

- Nama sesi: `p9-5-font-motion`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-5-font-motion`
- Batch: P9 jalur A
- PR: (belum)

## Brief

Kerjakan sub-phase **9.5 Interface font, Response font, Motion (14b.21d)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat 9.1–9.4 dan mockup dropdown 9.5a, PR 400, yang sudah disetujui pemilik). Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.5** di §11, §3–§7 untuk konteks, §12 keputusan pemilik 2026-11-11;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md` (mockup menang; nilai tanpa token memakai token terdekat);
- mockup `appearance-awal` (baris Interface font, Response font, Motion) dan keadaan dropdown terbuka dari 9.5a;
- pola 9.2–9.4: `apps/desktop/test/ui-sweep-scenarios.mjs`, `docs/status/uji-14b/p9-4/`.

Jalur A berurutan; 9.6 (Code font) menyusul. Dropdown Code font size dari 9.5a dikerjakan di 9.6, bukan di sini.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).
- Sapuan `reduced-motion` sesuai rencana (Reduced mematikan animasi walau OS Full), terang + gelap; screenshot berdampingan dengan mockup (baris font/Motion dan dropdown terbuka) di `docs/status/uji-14b/p9-5/`.

**Titik berhenti:** seperti di `docs/design/rencana-14b-21.md` untuk 9.5, ditambah: butuh font baru yang harus diunduh/dibundel (keputusan pemilik); butuh migrasi; keputusan visual yang tidak diatur mockup; berkas jauh melebihi daftar. Berhenti dan lapor ke main chat.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.1–9.4 sudah merge; mockup dropdown font (9.5a) disetujui pemilik. 9.5 font + Motion, lalu 9.6 Code font. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
