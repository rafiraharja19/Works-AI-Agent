# 14b 9.13 IPC desktop:notify

- Nama sesi: `p9-13-ipc-notify`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-13-ipc-notify`
- Batch: P9 jalur B
- PR: (belum)

## Brief

Kerjakan sub-phase **9.13 IPC `desktop:notify` + sambungan kategori chat (14b.21i)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.13** di §11 (berkas, mockup, logika, uji, selesai bila, titik berhenti), §3–§7 untuk konteks, §12 keputusan pemilik 2026-11-11;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md` (mockup menang; nilai tanpa token memakai token terdekat).

9.12 sudah merge (PR 399). Keputusan pemilik: 9.13 juga memeriksa dan menyambungkan kategori chat (menunggu jawaban, izin, latar selesai) yang belum tersambung oleh 12f; butuh pemicu backend baru → berhenti dan lapor. Sertakan tinjauan keamanan singkat di Status PR (`assertTrusted`, daftar putih argumen dan rute).

**Uji:**
- `cd apps/desktop && node --test test/units.test.mjs`, dengan angka.
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).

**Titik berhenti:** seperti di `docs/design/rencana-14b-21.md` untuk 9.13, ditambah: butuh migrasi; keputusan visual/keamanan yang tidak diatur rencana; berkas jauh melebihi daftar. Berhenti dan lapor ke main chat.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.12 sudah merge; 9.13 IPC notifikasi + sambungan kategori chat, lalu 9.14 pane Notifications setelah 9.11. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
