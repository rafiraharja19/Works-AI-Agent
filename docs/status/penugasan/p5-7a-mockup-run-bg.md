# 14b 5.7a Mockup alur "Run in background"

- Nama sesi: `p5-7a-mockup-run-bg`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-7a-mockup-run-bg`
- Batch: 4B lajur S (sisipan; PR 344 ditahan)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.7a Mockup alur "Run in background"** (dokumen desain saja, tanpa kode aplikasi). PR mockup **tidak di-merge sebelum pemilik menyetujui screenshot**.

Latar keputusan: PR 344 (5.7 isi menu ⋯) menyambungkan item "Run in background" ke dialog isian "Task" (`PromptDialog` yang sudah ada) lalu menjalankan perilaku `/bg` (15.5-f: sesi agen di percakapan baru; hasil lewat notifikasi dan Inbox). Mockup hanya menggambar item menunya. Pemilik meminta alurnya digambar di mockup dulu.

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Baca `CLAUDE.md`, `docs/design/apple-design.md`, contoh brief mockup `docs/status/penugasan/p5-1a-mockup-lipat.md`, dan implementasi di PR 344: `gh pr diff 344` (`conversation-menu.tsx`, `PromptDialog` label "Task"), `apps/ui/src/components/ui/prompt-dialog.tsx`, `apps/ui/src/lib/bg-command.ts`, `routes/chat.tsx` (`/bg`).

**Berkas:**
- `docs/design/mockup-14b.html`, seksi `<section id="side-chat">` (menu ⋯ toolbar ada di sana). Tambah keadaan baru; keadaan lama tidak diubah. Satu-satunya berkas mockup; jangan buat berkas baru.
- `docs/design/mockup-14b-spec/side-chat.md` dibangun ulang: `node scripts/mockup-spec.mjs`.
- `apps/desktop/scripts/gerbang-mockup.mjs` hanya bila perlu entri keadaan baru (sisi mockup).
- PNG di `docs/status/uji-14b/p5-7a/`.

**Yang digambar** (terang + gelap, 1280). Gambar **dua varian** supaya pemilik memilih:
- **Varian A (seperti PR 344):** klik "Run in background" → dialog modal kecil "Run in background" berisi isian tugas (multi-baris), tombol Cancel / Run, keterangan singkat bahwa tugas berjalan di percakapan baru dan hasilnya masuk Inbox. Setelah Run: toast/konfirmasi singkat (pakai pola toast Works yang ada).
- **Varian B:** klik "Run in background" → percakapan aktif saat ini diteruskan ke latar tanpa dialog (bila ada giliran berjalan), dan toolbar/rail menampilkan tanda tugas latar (kartu Background tasks). Bila tidak ada giliran berjalan, item nonaktif dengan tooltip.
- Untuk tiap varian: keadaan menu terbuka (item disorot), dialog/keadaan sesudah aksi, dan kartu Background tasks di rail yang memuat tugas baru.
- Gaya: Menu 4.4, IconButton 4.2, kartu rail 4.6, modal/dialog sesuai seksi `settings` atau pola dialog yang sudah ada di mockup. Tambah tombol keadaan untuk berpindah antar varian/langkah.

**Uji / bukti:**
- `node scripts/mockup-spec.mjs`, lalu tes determinisme spec (lihat `p0-5-mockup-spec.md`) hijau.
- Render PNG: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section side-chat --only mockup --widths 1280 --themes light,dark --out <sementara>`; salin PNG keadaan baru ke `docs/status/uji-14b/p5-7a/`.
- Audit fungsi lewat CDP: klik semua tombol keadaan baru; pastikan tidak ada yang rusak.
- `test_docs_sync` OK.

**Selesai bila:** dua varian tergambar (menu, aksi, rail), terang + gelap; PNG di repo; spec dibangun ulang; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual lain yang tidak diatur;
- perilaku varian B ternyata butuh backend yang tidak ada (tulis kebutuhannya, tetap gambar);
- lebih dari 2 berkas tambahan di luar brief.

**Aturan:**
- Tidak menyentuh kode aplikasi (`apps/ui/src`, `services/`).
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: keadaan/varian yang digambar, path PNG, tes, hal terbuka. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, path PNG, hal terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B (shell P5). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran visual dan satu-satunya berkas mockup; PR mockup tidak di-merge sebelum pemilik menyetujui screenshot (pola: PR 336, 338). PR 344 (5.7) ditahan sampai alur ini disetujui; sesudahnya sesi 5.7 menyesuaikan. Main chat (Opus) mengorkestrasi dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08
PR 345. Pemilik memilih **varian B**. Hapus varian A dari mockup, lalu bangun ulang spec dan PNG. Backend B didesain di 5.7b (`p5-7b-desain-bg-giliran.md`).
