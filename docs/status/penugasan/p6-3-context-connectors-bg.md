# 14b 6.3 Context, Connectors, Background

- Nama sesi: `p6-3-context-connectors-bg`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-3-context-connectors-bg`
- Batch: 4C (paralel 6.3/6.4/6.5; setelah 6.1 PR 358 merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.3 Context, Connectors, Background** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat 6.1 (PR 358). Baca:
- `CLAUDE.md`;
- §6.3 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI");
- `docs/design/apple-design.md`.

**Berkas:** komponen kartu Context, Connectors, dan Background di `apps/ui/src/components/inspector/` (+ tesnya); skrip Electron baru `apps/desktop/test/p6-3-kartu-interaksi.mjs`. Kartu Files (6.4), Sources (6.5), Environment, dan Changes tidak diubah. Label "Moved turn" (S4) di kartu Background dipertahankan.

**Acuan:** `docs/design/mockup-14b-spec/sidebar.md`. Salin CSS `.bar`, `.dot`, `.stop`, dan baris Background persis ke Status PR.
- Context: bar 56×4px radius 2 di header (`.bar`); warnanya mengikuti persentase sesuai mockup.
- Connectors: titik status 6px per baris.
- Background: baris dengan durasi `tabular-nums`, tombol stop `.stop` 16px (kotak 6px), dan ringkasan "N finished".

**Logika:** hanya gaya. Data persentase, status konektor, dan tugas latar memakai sumber yang ada. Tombol stop memanggil aksi stop yang sudah ada.

**Selesai bila:** screenshot gerbang sesuai; tes hijau.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `test-prism-language-map` gagal lokal sejak lama.
- Electron (`WORKS_DATA_DIR` sementara + `seed_ui_audit.py`; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p6-3/`. Maksimal 3 Electron bersamaan; sesi 6.3, 6.4, dan 6.5 berjalan paralel.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section sidebar --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`, lalu sandingkan dengan screenshot Works. Path di Status PR.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup; data yang dibutuhkan tidak ada di Works (jangan membuat tiruan); harus menyentuh kartu milik sesi paralel; lebih dari 2 berkas tambahan.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti path screenshot, CSS mockup yang disalin, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 4 batch 4C (isi kartu rail P6). Sudah di `main`: komponen dasar 4A, shell 4B, dan 6.1 (urutan kartu + Environment, PR 358). 6.3, 6.4, dan 6.5 berjalan paralel di kartu yang berbeda, lalu menyusul 6.6 dan 6.2. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran; nilai tanpa token memakai token terdekat; keputusan visual yang tidak diatur mockup ditanyakan ke pemilik. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Pemilik: label status Connectors dipertahankan (status tidak hanya lewat warna).

### 2026-11-09 — CI
PR 361: `ui-desktop` gagal karena `timeout CDP Page.captureScreenshot` di `activity-interaksi` (bukan berkas PR). Job diulang; akar ditangani T6.

### 2026-11-09 — merge
Konflik `session-cards-5e.test.tsx` (blok import) diselesaikan sesi (3f6f3f09). PR 361 merge (2927f056). CI hijau.
