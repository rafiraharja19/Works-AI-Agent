# 14b 6.5 Kartu Sources

- Nama sesi: `p6-5-sources`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-5-sources`
- Batch: 4C (paralel 6.3/6.4/6.5; setelah 6.1 PR 358 merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.5 Kartu Sources** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat 6.1 (PR 358). Baca:
- `CLAUDE.md`;
- §6.5 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI");
- `docs/design/apple-design.md`.

**Berkas:** komponen kartu Sources di `apps/ui/src/components/inspector/` (+ tes); skrip Electron baru `apps/desktop/test/p6-5-sources-interaksi.mjs`. Kartu lain tidak diubah.

**Acuan** (`docs/design/mockup-14b-spec/sources.md`, salin CSS ke Status PR):
- header 34px dengan `b` 500;
- subjudul "For latest answer" atau "Answer N of M";
- baris `.src` dengan padding 6px 10px dan hairline atas;
- favicon `.fav` 16px radius 4; fallback huruf 9px/500 di latar tinted;
- judul `.t1` regular `--text-primary`, domain `.t2` 11px;
- pill "Official" 10px tinted success;
- sorotan `.hl` `--bg-accent`.

**Logika:**
- Memilih jawaban di kolom chat (`.msel`) mengganti isi kartu.
- Tier dan fallback favicon diambil dari PR 208 (cari implementasi yang ada; jangan menulis ulang).
- Bila pemilihan jawaban di kolom chat belum ada di Works, berhenti dan lapor.

**Selesai bila:** seed dengan 5 sumber; screenshot gerbang; ganti jawaban mengganti isi kartu.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `test-prism-language-map` gagal lokal sejak lama.
- Electron (`WORKS_DATA_DIR` sementara + `seed_ui_audit.py`; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p6-5/`. Maksimal 3 Electron bersamaan; sesi 6.3, 6.4, dan 6.5 berjalan paralel.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section sources --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`, lalu sandingkan dengan screenshot Works. Path di Status PR.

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
Pemilihan jawaban (`.msel`) belum ada di Works. Mockup `sources` sudah menggambar dua keadaan. Pemilik: "Tetap buat mockup", lalu "Semua keadaan" (6.5a, `p6-5a-mockup-pilih-jawaban.md`). Sesi 6.5 menunggu.

### 2026-11-09 — keputusan pemilik
Mockup 6.5a (PR 362) disetujui beserta tiga usulan. 6.5 mengerjakan restyle dan pemilihan jawaban; batas berkas diperluas ke `chat.tsx` dan komponen jawaban.

### 2026-11-09 — merge
PR 364 merge (f1ca289a).
