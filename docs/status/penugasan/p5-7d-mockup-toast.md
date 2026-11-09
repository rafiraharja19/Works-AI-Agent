# 14b 5.7d Mockup posisi toast "Moved to background"

- Nama sesi: `p5-7d-mockup-toast`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-7d-mockup-toast`
- Batch: 4B lajur S (sisipan; posisi toast di PR 344 ditahan)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.7d: mockup dua versi posisi toast "Moved to background"**. Ini dokumen desain saja, tanpa kode aplikasi. PR mockup **tidak di-merge sebelum pemilik memilih**.

Latar: mockup seksi `side-chat` keadaan `bg-b2-sesudah` menaruh toast di tengah. Works (PR 344) memakai posisi standar toast Sonner, yaitu kanan bawah, dengan tombol "View task". Pemilik meminta kedua versi digambar.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`, `docs/design/apple-design.md`, contoh `docs/status/penugasan/p5-1a-mockup-lipat.md`, dan screenshot Works PR 344 (`git fetch origin pull/344/head:pr344`, folder `docs/status/uji-14b/p5-7/`).

**Berkas:**
- `docs/design/mockup-14b.html`, seksi `side-chat`, keadaan `bg-b2-sesudah`. Tambah dua varian; keadaan lain tidak diubah.
- Spec dibangun ulang dengan `node scripts/mockup-spec.mjs`.
- `apps/desktop/scripts/gerbang-mockup.mjs` diubah hanya bila perlu entri.
- PNG ke `docs/status/uji-14b/p5-7d/`.

**Yang digambar** (terang + gelap, 1280):
- **A:** toast di kanan bawah jendela, gaya toast Works (Sonner) dengan tombol "View task", seperti PR 344.
- **B:** toast di tengah, seperti mockup sekarang.

Keduanya memakai teks yang sama. Tambah tombol keadaan untuk berpindah varian, dan caption singkat per varian.

**Uji:** spec dibangun ulang dan tes determinisme spec hijau. Render PNG dengan `gerbang-mockup.mjs --section side-chat --only mockup --widths 1280 --themes light,dark`. Audit tombol keadaan lewat CDP (headless Chrome, bukan Electron). `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti:** keputusan visual lain; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh `apps/ui/src` atau `services/`.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (varian, path PNG, tes), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, path PNG.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B. "Run in background" varian B sudah diterapkan di PR 344 (S4). Satu-satunya beda dengan mockup yang belum diputuskan adalah posisi toast. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran dan satu-satunya berkas mockup. Main chat (Opus) mengorkestrasi. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Pemilik memilih varian A (toast kanan bawah). PR 354: varian B dihapus, lalu merge.
