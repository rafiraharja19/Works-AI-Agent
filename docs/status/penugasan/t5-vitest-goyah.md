# 14b T5 Vitest dan activity-interaksi goyah di CI

- Nama sesi: `t5-vitest-goyah`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-t5-vitest-goyah`
- Batch: 4B (sisipan; tes goyah)
- PR: (belum)

## Brief

Kerjakan sub-phase **T5: tes UI goyah di CI saat mesin sibuk**. Lingkup: tes dan konfigurasi tes, kecuali akarnya ada di kode.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md` dan contoh tes goyah sebelumnya: `docs/status/penugasan/t3-supervisor-goyah.md` dan `t4-suite-macet.md`.

**Gejala (2026-11-09; PR tidak menyentuh berkas tes yang gagal):**
1. Job `ui-desktop` PR 344, tiga run, gagal di tes berbeda tiap run, semuanya `TestingLibraryElementError: Unable to find ...`:
   - `chat-mode-picker.test.tsx` ("Work mode: Plan"; yang ditemukan "Work mode: Manual");
   - `subagents-section.test.tsx` (role button "Edit");
   - `knowledge/catalog-tab.test.tsx` (teks /Off by default/);
   - `settings/developer-section.test.tsx` (switch "Turn on the MCP server", button "Create token").
   Job: 128946859185, 128968852881.
2. PR 353, job 128968865239: `subagents-section.test.tsx` gagal, 1062/1063 lulus.
3. `apps/desktop` `test:activity-interaksi`: gagal tanpa tes bernama (dugaan macet) di CI PR 350, dan macet lokal di sesi 5.8b setelah "giliran lain dengan perintah sama tanpa izin".

Log job: `gh api repos/rafiraharja19/Works-AI-Agent/actions/jobs/<job>/logs --allow-escape-sequences`.

**Logika:**
1. Cari akar per tes. Kemungkinan: `findBy*`/`waitFor` dengan batas default 1000 ms di mesin sibuk; data kueri (React Query) yang belum dimuat; mock yang bocor antar tes; timer palsu; urutan antar berkas. Bandingkan dengan konfigurasi `apps/ui` (vitest config, setup tes, `asyncUtilTimeout`, `pool`/`threads`).
2. Reproduksi di bawah beban: vitest penuh berulang sambil membebani CPU (mis. 2 vitest paralel, atau `--pool threads --poolOptions.threads.maxThreads` berbeda). Catat angka.
3. Perbaiki akar tanpa melonggarkan asersi dan tanpa retry tes. Menaikkan batas waktu async global hanya boleh bila terbukti satu-satunya akar adalah beban CPU; sertakan angka dan alasannya di PR. Membatasi paralelisme worker vitest di CI boleh bila datanya mendukung.
4. `activity-interaksi`: cari titik macet dan perbaiki di skrip uji. Bila akarnya di kode produksi, berhenti dan lapor.

**Uji:**
- `cd apps/ui && npx vitest run` penuh 5× berturut-turut dan 5× di bawah beban, semuanya 0 gagal kecuali `test-prism-language-map` (gagal lokal sejak lama; jelaskan apakah juga gagal di CI).
- `activity-interaksi` 3× lulus (Electron, `WORKS_DATA_DIR` sementara). Maksimal 3 Electron bersamaan.
- Catat angka dan durasi.

**Titik berhenti:** akar di kode produksi; butuh mengubah lebih dari 5 berkas tes; tidak bisa direproduksi setelah upaya wajar (laporkan analisis dan usulan).

**Aturan:**
- Jangan sentuh DB nyata. Jangan melonggarkan tes.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (akar per tes, uji + angka, beda tersisa), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, akar, angka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. CI berjalan di runner self-hosted (2 runner) yang berbagi mesin (RAM 11,7 GB) dengan sesi uji. Aturan pemilik: tes goyah diperbaiki lewat sub-phase T-n, tidak dilonggarkan (T1 PR 313, T2 PR 324, T3 PR 340, T4 PR 349). Pemilik menyetujui T5 pada 2026-11-09. PR 344 dan 353 di-rerun sementara itu. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09 — dihentikan pemilik
Semua tugas dihentikan. Perubahan T5 belum di-commit, hanya ada di worktree `fase-14b-t5-vitest-goyah-552d21`: `apps/ui/src/test/setup.ts` (`asyncUtilTimeout` 5000) dan `vite.config.ts` (`setupFiles`). Uji `activity-interaksi` 3x belum selesai. PR 344 dan 353 merah (`ui-desktop` goyah) dan menunggu T5.

### 2026-11-09 — merge
PR 355 merge (500c4069). Sisa: worker vitest timeout saat start di bawah beban ekstrem; activity-interaksi lambat (13+ menit).
