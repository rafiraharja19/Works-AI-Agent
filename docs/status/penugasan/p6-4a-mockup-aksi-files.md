# 14b 6.4a Mockup aksi baris kartu Files

- Nama sesi: `p6-4a-mockup-aksi-files`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-4a-mockup-aksi-files`
- Batch: 4C (sisipan; sesi 6.4 menunggu)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.4a: mockup aksi baris kartu Files**. Ini dokumen desain saja, tanpa kode aplikasi. PR mockup **tidak di-merge sebelum pemilik memilih**.

Latar: rencana §6.4 meminta baris `.li` 24px, dengan klik baris = aksi utama dan aksi lain lewat "menu klik kanan yang sudah ada". Menu itu ternyata tidak ada di Works. Aksi yang sekarang ada di `apps/ui/src/components/inspector/files-card.tsx`:
- berkas unggahan: preview (aksi utama), Unduh (SaveMenu), Lompat ke pesan;
- berkas hasil: buka artifact (aksi utama), Lompat ke pesan.

Mockup seksi `sidebar` (kartu Files) diam soal aksi tambahan, jadi pemilik meminta mockup dulu.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca `CLAUDE.md`, `docs/design/apple-design.md` (menu konteks dan aksi baris di macOS), contoh `docs/status/penugasan/p6-1a-mockup-baris-folder.md`, dan `files-card.tsx`.

**Berkas:**
- `docs/design/mockup-14b.html`, kartu Files di seksi `sidebar`. Tambah keadaan baru; keadaan lama tidak diubah.
- Spec dibangun ulang dengan `node scripts/mockup-spec.mjs`.
- `apps/desktop/scripts/gerbang-mockup.mjs` diubah hanya bila perlu.
- PNG ke `docs/status/uji-14b/p6-4a/`.

**Yang digambar** (terang + gelap, 1280). Tiga varian, masing-masing dengan keadaan diam dan keadaan aksi terbuka:
- **A:** menu klik kanan (gaya Menu 4.4) berisi Unduh dan Lompat ke pesan; keadaan diam tanpa tanda apa pun.
- **B:** ikon aksi kecil (unduh, lompat) muncul di kanan saat baris di-hover; ukuran disembunyikan saat hover.
- **C:** tombol ⋯ kecil muncul saat hover dan membuka menu yang sama dengan A.

Tambah tombol keadaan dan caption per varian, termasuk catatan cara keyboard menjangkau aksi.

**Uji:** spec dibangun ulang dan tes determinisme spec hijau. Render PNG dengan `gerbang-mockup.mjs --section sidebar --only mockup --widths 1280 --themes light,dark`. Audit lewat CDP headless Chrome. `test_docs_sync` OK (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti:** keputusan visual lain; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh `apps/ui/src` atau `services/`.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (varian, path PNG, tes), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, path PNG.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4C (isi rail P6). Sesi 6.4 (kartu Files) berhenti karena menu klik kanan yang dirujuk rencana tidak ada. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran dan satu-satunya berkas mockup. PR mockup menunggu pilihan pemilik. Main chat (Opus) mengorkestrasi. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Pemilik memilih varian C. Hapus A dan B, lalu merge.

### 2026-11-09 — merge
PR 360 merge (81158079), varian C saja.
