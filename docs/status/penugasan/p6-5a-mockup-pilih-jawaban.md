# 14b 6.5a Mockup pemilihan jawaban dan kartu Sources

- Nama sesi: `p6-5a-mockup-pilih-jawaban`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-5a-mockup-pilih-jawaban`
- Batch: 4C (sisipan; sesi 6.5 menunggu)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.5a: mockup semua keadaan pemilihan jawaban dan kartu Sources**. Ini dokumen desain saja, tanpa kode aplikasi. PR mockup **tidak di-merge sebelum pemilik menyetujui screenshot**.

Latar: seksi `sources` di `docs/design/mockup-14b.html` sudah menggambar dua keadaan:
- jawaban di kolom chat bisa diklik (`.msel`, `.msel.cur` latar `--surface-1`);
- subjudul kartu `#srcFor` berganti antara "For latest answer" dan "Answer N of M".

Works belum punya pemilihan jawaban, dan sesi 6.5 berhenti di titik berhenti. Pemilik meminta semua keadaan digambar dulu.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`, `docs/design/apple-design.md`, `docs/design/mockup-14b-spec/sources.md`, dan contoh `docs/status/penugasan/p6-1a-mockup-baris-folder.md`.

**Berkas:**
- `docs/design/mockup-14b.html`, seksi `sources`. Tambah keadaan; keadaan lama dipertahankan kecuali bertentangan.
- Spec dibangun ulang dengan `node scripts/mockup-spec.mjs`.
- `apps/desktop/scripts/gerbang-mockup.mjs`: tambahkan seksi `sources` ke daftar `--section` (saat ini belum ada) beserta entri keadaannya.
- PNG ke `docs/status/uji-14b/p6-5a/`.

**Keadaan yang digambar** (terang + gelap, 1280), masing-masing dengan tombol keadaan dan caption:
1. Jawaban terbaru terpilih (bawaan): subjudul "For latest answer", dan kartu berisi sumber jawaban terbaru.
2. Jawaban lama terpilih: subjudul "Answer N of M", dan kartu berisi sumber jawaban itu.
3. Jawaban tanpa sumber terpilih: kartu kosong dengan teks keadaan kosong singkat. Bila mockup diam soal teksnya, pakai "No sources for this answer" dan catat sebagai usulan.
4. Hover di jawaban yang tidak terpilih.
5. Fokus keyboard di jawaban (cincin fokus). Catat di caption cara memilih dengan keyboard (Enter/Space).
6. Sorotan sitasi dua arah yang sudah ada (`.hl`) dipertahankan.

**Uji:** spec dibangun ulang dan tes determinisme spec hijau. Render PNG dengan `gerbang-mockup.mjs --section sources --only mockup --widths 1280 --themes light,dark`. Audit tombol keadaan lewat CDP headless Chrome. `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti:** keputusan visual lain yang tidak bisa diturunkan dari mockup; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh `apps/ui/src` atau `services/`.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (keadaan, path PNG, tes, usulan teks), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, path PNG.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4C (isi rail P6). Sesi 6.5 (kartu Sources) berhenti karena pemilihan jawaban di kolom chat belum ada di Works. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran dan satu-satunya berkas mockup. PR mockup menunggu persetujuan pemilik. Main chat (Opus) mengorkestrasi. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Pemilik menyetujui PNG dan tiga usulan. Merge setelah CI hijau.

### 2026-11-09 — merge
PR 362 merge (6ae4c382).
