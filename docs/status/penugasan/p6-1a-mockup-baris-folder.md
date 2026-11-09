# 14b 6.1a Mockup baris folder kartu Environment

- Nama sesi: `p6-1a-mockup-baris-folder`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-1a-mockup-baris-folder`
- Batch: 4C (sisipan; PR 358 ditahan)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.1a: mockup baris folder kartu Environment dengan aksi "Change…"**. Ini dokumen desain saja, tanpa kode aplikasi. PR mockup **tidak di-merge sebelum pemilik memilih**.

Latar: rencana §6.1 meminta baris folder kerja + "Change…" (ganti folder). Mockup seksi `sidebar` (kartu Environment, `.li` folder) hanya menampilkan nama folder + path induk abu, tanpa aksi. PR 358 menaruh "Change…" di tempat path dan memindah path penuh ke tooltip. Pemilik meminta mockup dulu.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md` dan `docs/design/apple-design.md`;
- contoh mockup `docs/status/penugasan/p5-1a-mockup-lipat.md`;
- screenshot Works PR 358 (`git fetch origin pull/358/head:pr358`, folder `docs/status/uji-14b/p6-1/`).

**Berkas:**
- `docs/design/mockup-14b.html`, kartu Environment di seksi `sidebar`. Tambah keadaan/varian baru; keadaan lama tidak diubah.
- Spec dibangun ulang dengan `node scripts/mockup-spec.mjs`.
- `apps/desktop/scripts/gerbang-mockup.mjs` diubah hanya bila perlu.
- PNG ke `docs/status/uji-14b/p6-1a/`.

**Yang digambar** (terang + gelap, 1280). Tiga varian baris folder:
- **A:** nama folder + "Change…" (seperti PR 358), path penuh di tooltip.
- **B:** nama folder + path induk abu (seperti mockup sekarang); "Change…" muncul di kanan saat baris di-hover.
- **C:** nama folder + path induk abu; klik baris membuka pemilih folder, tanpa tombol terlihat; ikon kecil di kanan saat hover.

Tambah tombol keadaan dan caption per varian. Untuk B dan C, gambar keadaan hover.

**Uji:** spec dibangun ulang dan tes determinisme spec hijau. Render PNG dengan `gerbang-mockup.mjs --section sidebar --only mockup --widths 1280 --themes light,dark`. Audit tombol keadaan dan hover lewat CDP (headless Chrome). `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti:** keputusan visual lain; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh `apps/ui/src` atau `services/`.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (varian, path PNG, tes), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, path PNG.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4C (isi rail P6). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran dan satu-satunya berkas mockup. PR mockup menunggu pilihan pemilik (pola PR 336, 345, 352, 354). PR 358 (6.1) ditahan sampai varian dipilih. Main chat (Opus) mengorkestrasi. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Pemilik memilih varian B. Hapus A dan C, lalu merge.
