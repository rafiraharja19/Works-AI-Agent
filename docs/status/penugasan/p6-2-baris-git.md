# 14b 6.2 Baris Git di kartu Environment

- Nama sesi: `p6-2-baris-git`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-2-baris-git`
- Batch: 4C (terakhir)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.2 Baris Git (K16)** di kartu Environment (UI `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Main harus memuat 6.1 (PR 358, baris folder varian B), 3.7b katalog GitHub (PR 329), dan 6.6 (PR 365). Baca:
- `CLAUDE.md`;
- §6.2 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI", "Titik berhenti");
- `docs/design/apple-design.md`.

**Langkah 1, periksa API dulu.** Cari endpoint yang dibutuhkan di `services/agent`:
- `GET git` (branch, worktree, keadaan kotor, PR terkait);
- `PUT work-folder`;
- ganti branch;
- `catalog_id` GitHub untuk "Connect GitHub" (3.7b).
- **Bila API ganti branch atau data PR tidak ada, berhenti dan lapor.** Jangan membuat tiruan. Perubahan backend hanya boleh bila kecil dan tanpa migrasi; tanpa itu, tanya dulu.

**Berkas:**
- `apps/ui/src/components/inspector/environment-card.tsx`;
- komponen popover kecil baru (pakai Menu 4.4 atau popover yang sudah ada bila cocok);
- `i18n.tsx`;
- tes terkait;
- skrip Electron baru `apps/desktop/test/p6-2-git-interaksi.mjs`.
- Baris folder (6.1 varian B) dan kartu lain tidak diubah.

**Acuan mockup:** mockup 0.3 di `docs/design/mockup-14b.html` (baris Git, popover, Connect GitHub). Cari seksinya dengan `node scripts/mockup-spec.mjs`, baca berkas spec yang sesuai di `docs/design/mockup-14b-spec/`, dan salin CSS dan markup kunci ke Status PR.

**Logika:**
- Query `GET git`, refetch tiap 15 detik saat jendela fokus dan setelah tiap giliran selesai.
- Pilih worktree memanggil `PUT work-folder`, lalu invalidasi query git dan folder (pola 6.1).
- Pilih branch memanggil API ganti branch. Galat "perubahan belum di-commit" tampil sebagai baris galat 12px `--text-danger` di popover.
- Klik "#123" membuka URL PR di browser bawaan sistem, lewat jalur `openExternal` yang sudah ada.
- "Connect GitHub" membuka pemasangan katalog untuk `catalog_id` GitHub.
- Popover bisa dijangkau keyboard: buka dengan Enter/Space, panah, Esc menutup, fokus kembali ke pemicu.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Tes unit untuk refetch, pilih worktree, ganti branch sukses dan galat kotor, klik PR, dan Connect GitHub.
- Electron dengan repo demo 1.3: dua branch, satu worktree tambahan, keadaan kotor.
  - Pakai `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`). Repo demo dibuat di folder sementara, jangan di repo Works.
  - Terang + gelap, 1280 dan 1712.
  - Ganti branch di keadaan bersih berhasil; di keadaan kotor menampilkan galat.
  - Pilih worktree mengubah folder.
  - Screenshot di `docs/status/uji-14b/p6-2/`. Maksimal 3 Electron bersamaan.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`, sandingkan dengan screenshot Works. Path di Status PR.
- Bila backend diubah: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal.

**Selesai bila:** uji Electron dengan repo demo lulus dan tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- API ganti branch atau data PR tidak ada;
- butuh migrasi;
- keputusan visual yang tidak diatur mockup;
- lebih dari 2 berkas tambahan.

**Aturan:**
- DB nyata tidak disentuh.
- Jangan menjalankan git checkout di repo Works dari uji.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti path screenshot, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 4 batch 4C (isi kartu rail P6). 6.1 dan 6.3–6.6 sudah merge; 6.2 adalah sub-phase terakhir batch ini. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran; nilai tanpa token memakai token terdekat. Pemilik menyetujui 6.2 pada 2026-11-09. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09 — dihentikan pemilik
Giliran sesi dihentikan saat bekerja. Belum ada push atau PR.

### 2026-11-09 — merge
PR 367 merge (885cf613). CI hijau. Electron 52/52 (laporan sesi). Sisa: Connect GitHub tanpa sorot item katalog; pemicu popover hanya baris cabang; popover belum diuji <1280.
