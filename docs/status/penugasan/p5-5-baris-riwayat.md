# 14b 5.5 Baris riwayat terpilih dan titik status (Revisi 11)

- Nama sesi: `p5-5-baris-riwayat`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-5-baris-riwayat`
- Batch: 4B lajur A (terakhir; setelah 5.4 PR 353 merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.5 Baris riwayat terpilih dan titik status** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat 5.3 (PR 350) dan 5.4 (PR 353). Baca `CLAUDE.md`, §5.5 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, serta `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI").

**Berkas:**
- `apps/ui/src/components/sidebar-recents.tsx` (baris riwayat; cari ulang baris yang dirujuk rencana, karena 5.3 dan 5.4 mengubah berkas ini);
- `apps/ui/src/styles.css` (kelas `shadow-active-bar`);
- tes `sidebar-recents.test.tsx`;
- skrip Electron `apps/desktop/test/p5-3-recents-interaksi.mjs` diperluas, atau skrip baru `p5-5-riwayat-interaksi.mjs`.

**Acuan:** mockup seksi `sidebar-kanal` (`docs/design/mockup-14b-spec/sidebar-kanal.md`, baris chat dan `.dot`).
- Baris terpilih memakai latar `--surface-0` (= `bg-surface-2`) rata dan teks `--text-primary`. `shadow-active-bar` dan `bg-accent/10` dihapus.
- Hapus kelas `shadow-active-bar` dari `styles.css` bila tidak dipakai di tempat lain (grep dulu).
- Titik `.dot` 8px di kanan judul, setelah judul yang ber-ellipsis dan sebelum aksi hover:
  - generating: `--text-accent`;
  - waiting: `--text-warning` (oranye, tanpa kedip);
  - unread: `--text-secondary` (abu).
- Salin CSS persis dari spec ke Status PR. Nilai tanpa token memakai token terdekat.

**Logika:** hanya gaya. Sumber keadaan generating/waiting/unread memakai data yang sudah ada. Bila salah satu keadaan tidak punya sumber data di Works, berhenti dan lapor; jangan membuat data tiruan.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `test-prism-language-map` gagal lokal sejak lama.
- Tes unit: kelas baris terpilih tanpa `shadow-active-bar`/`bg-accent/10`; titik per keadaan dengan warna yang benar; tanpa animasi kedip.
- Electron (`WORKS_DATA_DIR` sementara + `seed_ui_audit.py`, yang memuat tiga keadaan titik dari seed 1.3; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p5-5/`. Maksimal 3 Electron bersamaan.
- Gerbang: `gerbang-mockup.mjs --section sidebar-kanal --only mockup --widths 1280,1712 --themes light,dark`, sandingkan dengan screenshot Works. Path di Status PR.

**Selesai bila:** screenshot gerbang dengan tiga keadaan titik; tes hijau.

**Titik berhenti:** keputusan visual yang tidak diatur mockup; keadaan titik tanpa sumber data; lebih dari 2 berkas tambahan.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B, lajur A sidebar berurutan 5.1 → 5.5. Sudah di `main`: 5.1–5.4, 5.1a, dan 5.3a. 5.5 adalah sub-phase terakhir lajur A. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Paralel: S5 (dokumen arsitektur, tanpa kode UI). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.
