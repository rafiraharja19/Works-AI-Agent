# 14b 7.8 Kartu berkas inline (5A)

- Nama sesi: `p7-8-kartu-berkas`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-8-kartu-berkas`
- Batch: 5A (lajur E1)
- PR: [#377](https://github.com/rafiraharja19/Works-AI-Agent/pull/377)

## Brief

Kerjakan sub-phase **7.8 Kartu berkas inline** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.8 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/activity-stream.md` (kartu `ci-report.md`: ikon `ti-file-description` 20px, nama 13px, "Markdown · 4 KB" 12px muted, tombol Preview 12px, max-width 340px). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** komponen baru kartu berkas di jawaban bot (di `components/activity/` atau dekat renderer jawaban), pemanggilnya, `i18n.tsx`, tes unit, dan skrip seed demo bila perlu satu berkas hasil tool. Skrip Electron baru `apps/desktop/test/p7-8-kartu-berkas-interaksi.mjs`.
- 7.1 sudah merge (PR 375); ikuti gaya kartu activity yang baru.
- Jangan menyentuh `question-card/` (lajur C) atau `chat-composer.tsx` (lajur E2).

**Logika:**
- Kartu muncul saat tool menghasilkan berkas. Pakai data event/artefak yang sudah ada; jangan buat endpoint baru.
- Klik kartu atau Preview membuka preview berkas yang sudah ada di Works.
- Bila event tool tidak membawa path/nama/ukuran berkas, berhenti dan lapor.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Electron: demo seed menghasilkan satu berkas, kartu tampil, klik membuka preview; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-8/`, berdampingan dengan mockup.

**Selesai bila:** uji Electron lulus, tes hijau, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- event tool tidak membawa data berkas;
- butuh perubahan backend;
- lebih dari 6 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (beberapa sesi berjalan paralel; batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya di Status PR. Nilai tanpa token memakai token terdekat.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5 batch 5A (kolom chat P7), disetujui pemilik 2026-11-10. Lajur E1: 7.1 sudah merge (PR 375), sesi ini 7.8. Lajur lain paralel: C kartu (7.2), E2 composer (7.6). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 377 merge (7d3fa047). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
