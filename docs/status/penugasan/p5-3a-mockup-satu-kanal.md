# 14b 5.3a Mockup Recents satu kanal

- Nama sesi: `p5-3a-mockup-satu-kanal`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-3a-mockup-satu-kanal`
- Batch: 4B lajur A (sisipan; PR 350 ditahan)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.3a: mockup keadaan Recents dengan satu kanal**. Ini dokumen desain saja, tanpa kode aplikasi. PR mockup **tidak di-merge sebelum pemilik menyetujui screenshot**.

Latar: PR 350 (5.3) menerapkan gaya `sidebar-kanal`. Mockup hanya menggambar Recents dengan beberapa kanal: ada judul kanal, dan baris chat serta label hari menjorok 28px. Bila hanya ada satu kanal, Works tidak menampilkan judul kanal. Sesi 5.3 lalu memilih indentasi 10px tanpa dasar mockup. Pemilik meminta keadaan ini digambar dulu.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`, `docs/design/apple-design.md`, contoh `docs/status/penugasan/p5-1a-mockup-lipat.md`, dan `gh pr view 350` serta screenshot `docs/status/uji-14b/p5-3/` di branch PR 350 (`git fetch origin pull/350/head:pr350`).

**Berkas:**
- `docs/design/mockup-14b.html`, seksi `sidebar-kanal`. Tambah keadaan baru; keadaan lama tidak diubah. Ini satu-satunya berkas mockup.
- Spec dibangun ulang dengan `node scripts/mockup-spec.mjs`.
- `apps/desktop/scripts/gerbang-mockup.mjs` diubah hanya bila perlu entri keadaan baru.
- PNG ke `docs/status/uji-14b/p5-3a/`.

**Yang digambar** (terang + gelap, 1280): keadaan "satu kanal", berisi Starred, label "Recents", label hari, dan baris chat tanpa judul kanal. Buat **dua varian** supaya pemilik memilih:
- **A:** baris chat dan label hari rata 10px dengan label Recents (pilihan PR 350).
- **B:** tetap menjorok 28px seperti mode banyak kanal.

Tambah tombol keadaan untuk berpindah varian, dan caption singkat per varian.

**Uji:** spec dibangun ulang dan tes determinisme spec hijau. Render PNG dengan `gerbang-mockup.mjs --section sidebar-kanal --only mockup --widths 1280 --themes light,dark`. Audit tombol keadaan lewat CDP. `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti:** keputusan visual lain; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh `apps/ui/src` atau `services/`.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (varian, path PNG, tes), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, path PNG.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B, lajur A sidebar. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran visual dan satu-satunya berkas mockup. PR mockup tidak di-merge sebelum pemilik menyetujui screenshot (pola PR 336, 338, 345). PR 350 (5.3) ditahan sampai varian dipilih. Main chat (Opus) mengorkestrasi. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Pemilik memilih varian A. PR 352 merge (78fa5eaa).
