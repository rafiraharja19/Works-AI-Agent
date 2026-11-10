# 14b 6.6a Mockup warna avatar peran `cod`

- Nama sesi: `p6-6a-mockup-warna-cod`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-6a-mockup-warna-cod`
- Batch: 4C (sisipan; PR 365 menunggu)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.6a: mockup warna avatar peran `cod` di kartu Subagen**. Ini dokumen desain saja, tanpa kode aplikasi. PR mockup **tidak di-merge sebelum pemilik memilih**.

Latar: seksi `subagen` di `docs/design/mockup-14b.html` memakai `.av.cod{background:var(--bg-pro);color:var(--text-pro)}` (baris sekitar 1884; juga larik `col` sekitar baris 1362). Namun `--bg-pro` dan `--text-pro` **tidak didefinisikan** di mockup maupun di Works, sehingga avatar `cod` tampil tanpa latar. PR 365 (6.6) memakai warna info sebagai pengganti. Pemilik meminta mockup dulu.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`, `docs/design/apple-design.md` (warna sistem: systemPurple/systemIndigo, terang dan gelap), contoh `docs/status/penugasan/p6-1a-mockup-baris-folder.md`, dan token warna di bagian atas mockup (`--bg-accent`, `--bg-info` bila ada, `--text-*`).

**Berkas:**
- `docs/design/mockup-14b.html`, seksi `subagen`. Tambah keadaan baru; keadaan lama tidak diubah kecuali definisi token.
- Spec dibangun ulang dengan `node scripts/mockup-spec.mjs`.
- `apps/desktop/scripts/gerbang-mockup.mjs`: tambah seksi `subagen` bila belum ada.
- PNG ke `docs/status/uji-14b/p6-6a/`.

**Yang digambar** (terang + gelap, 1280). Dua varian kartu Subagen dengan keempat peran (res, cod, rev, wri) terlihat bersamaan:
- **A (violet):** definisikan `--bg-pro` dan `--text-pro` dengan pola yang sama seperti token `--bg-*`/`--text-*` lain, berbasis systemPurple HIG. Kontras teks minimal 4.5:1 terang dan gelap; catat angkanya.
- **B (info):** `cod` memakai token info yang sudah ada, seperti PR 365.

Tambah tombol keadaan dan caption per varian, berisi nilai token dan rasio kontras.

**Uji:** spec dibangun ulang dan tes determinisme spec hijau. Render PNG dengan `gerbang-mockup.mjs --section subagen --only mockup --widths 1280 --themes light,dark`. Audit lewat CDP headless Chrome. `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti:** keputusan visual lain; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh `apps/ui/src` atau `services/`.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (varian, nilai token, kontras, path PNG, tes), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, path PNG.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4C (isi rail P6). PR 365 (6.6 kartu Subagen) menunggu keputusan warna `cod`. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran dan satu-satunya berkas mockup. PR mockup menunggu pilihan pemilik. Main chat (Opus) mengorkestrasi. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Pemilik memilih varian A (violet). Hapus B, lalu merge.

### 2026-11-09 — merge
PR 366 merge (aca476a6). CI hijau.
