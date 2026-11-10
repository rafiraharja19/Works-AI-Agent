# 14b R1 Ruang kosong di bawah viewport

- Nama sesi: `r1-ruang-bawah`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-r1-ruang-bawah`
- Batch: revisi pemilik 2026-11-10
- PR: (belum)

## Brief

Kerjakan **R1: hapus ruang kosong di bawah viewport** sesuai [docs/design/rencana-r1-ruang-bawah.md](../../design/rencana-r1-ruang-bawah.md) (disetujui pemilik). Foto masukan: `docs/design/foto-pasca-audit/r1-ruang-bawah.png`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- rencana R1 di atas, lewat `git show origin/fase-14b-g5a-catatan:docs/design/rencana-r1-ruang-bawah.md`;
- `docs/design/apple-design.md`;
- mockup `sidebar-kanal` (jarak bawah Settings). Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section sidebar-kanal --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Urutan wajib:**
1. Audit dulu. Tulis tabel angka per keadaan ke `docs/status/r1-ruang-bawah.md`, lalu commit dan push sebelum memperbaiki.
2. Perbaiki di akar, satu tempat.
3. Uji sesuai rencana.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree (Prism tidak terpasang); lulus di CI.
- Electron `apps/desktop/test/r1-ruang-bawah-interaksi.mjs`, sesuai rencana.
- Bila menyentuh `apps/desktop/src`: `cd apps/desktop && node --test test/units.test.mjs`.

**Selesai bila:** audit tercatat, selisih 0px di semua keadaan, uji Electron lulus, screenshot berdampingan lengkap.

**Titik berhenti:** lihat rencana. Akar di jendela Electron/Windows → berhenti dan lapor, termasuk opsi perbaikannya.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (akar, angka audit, uji, path screenshot, beda tersisa), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya.
- Lapor: nomor PR, akar, angka, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Pemilik melihat pita kosong di bagian paling bawah jendela, termasuk di bawah Settings di sidebar. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
