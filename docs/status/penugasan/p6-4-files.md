# 14b 6.4 Kartu Files (Revisi 9)

- Nama sesi: `p6-4-files`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-4-files`
- Batch: 4C (paralel 6.3/6.4/6.5; setelah 6.1 PR 358 merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.4 Kartu Files (Revisi 9)** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat 6.1 (PR 358). Baca:
- `CLAUDE.md`;
- §6.4 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI");
- `docs/design/apple-design.md`.

**Berkas:** `apps/ui/src/components/inspector/files-card.tsx` (+ tes); skrip Electron baru `apps/desktop/test/p6-4-files-interaksi.mjs`. Catatan: 6.1 memindah `isOutputFile` ke berkas ini; jangan merusaknya. Kartu lain tidak diubah.

**Acuan `.li`** (`docs/design/mockup-14b-spec/sidebar.md`, salin CSS ke Status PR):
- baris 24px berisi ikon tipe 14px muted (padanan lucide untuk `ti-file-text`, `ti-photo`, `ti-file-code`, dst.);
- nama ber-ellipsis 12px;
- ukuran di kanan, 12px muted `tabular-nums`.
- Tile lama dihapus.

**Logika:**
- Klik baris = aksi utama yang ada (buka/preview).
- Aksi lain lewat menu klik kanan yang sudah ada.
- Tidak ada tombol hover baru (mockup diam).
- Baris bisa dijangkau keyboard (Enter = aksi utama).

**Selesai bila:** screenshot gerbang; tes aksi berkas yang ada tetap hijau.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `test-prism-language-map` gagal lokal sejak lama.
- Electron (`WORKS_DATA_DIR` sementara + `seed_ui_audit.py`; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p6-4/`. Maksimal 3 Electron bersamaan; sesi 6.3, 6.4, dan 6.5 berjalan paralel.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section sidebar --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`, lalu sandingkan dengan screenshot Works. Path di Status PR.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup; data yang dibutuhkan tidak ada di Works (jangan membuat tiruan); harus menyentuh kartu milik sesi paralel; lebih dari 2 berkas tambahan.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti path screenshot, CSS mockup yang disalin, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 4 batch 4C (isi kartu rail P6). Sudah di `main`: komponen dasar 4A, shell 4B, dan 6.1 (urutan kartu + Environment, PR 358). 6.3, 6.4, dan 6.5 berjalan paralel di kartu yang berbeda, lalu menyusul 6.6 dan 6.2. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran; nilai tanpa token memakai token terdekat; keputusan visual yang tidak diatur mockup ditanyakan ke pemilik. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-09 — titik berhenti
Menu klik kanan yang dirujuk rencana tidak ada (onContextMenu = 0). Pemilik: "Buat mockup dulu" (6.4a, `p6-4a-mockup-aksi-files.md`). Sesi 6.4 menunggu.

### 2026-11-09 — pilihan pemilik
Varian C (tombol ⋯ saat hover/fokus + klik kanan/Shift+F10, Menu 4.4). PR 360: A dan B dihapus lalu merge. Sesi 6.4 lanjut.

### 2026-11-09 — merge
PR 363 merge (94e6fb50). Electron 32/32 setelah uji ulang dark-1712. Sisa: timeout `Page.captureScreenshot` pada jalan penuh berurutan (T6).
