# 14b 5.8a Mockup rail + side chat di layar sempit

- Nama sesi: `p5-8a-mockup-sempit`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-8a-mockup-sempit`
- Batch: 4B lajur E (sisipan setelah 5.8 merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.8a Mockup rail + side chat di layar sempit** (dokumen desain saja, tanpa kode aplikasi). PR mockup **tidak di-merge sebelum pemilik menyetujui screenshot**.

Latar keputusan: 5.8 (PR 337, sudah merge) tidak punya acuan untuk dua keadaan: (1) lebar 1280 dengan rail (282px) dan side chat Expand (640px) terbuka bersamaan, sehingga kolom chat sempit; (2) layar di bawah 1280. Pemilik meminta keduanya digambar di mockup dulu.

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Baca `CLAUDE.md`, §5.8 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/apple-design.md`, contoh brief mockup `docs/status/penugasan/p5-1a-mockup-lipat.md`, dan implementasi 5.8 (`apps/ui/src/routes/chat.tsx`, `session-rail.tsx`, `side-chat-layout.tsx`; PR 337, screenshot `docs/status/uji-14b/p5-8/`).

**Berkas:**
- `docs/design/mockup-14b.html`, seksi `<section id="side-chat">` (srcdoc). Tambah keadaan baru; keadaan lama tidak diubah.
- `docs/design/mockup-14b-spec/side-chat.md` dibangun ulang: `node scripts/mockup-spec.mjs` (jangan edit tangan).
- `apps/desktop/scripts/gerbang-mockup.mjs` hanya bila perlu entri keadaan baru (sisi mockup).
- PNG di `docs/status/uji-14b/p5-8a/`.

**Yang digambar** (terang + gelap). Untuk tiap keadaan, gambar **dua varian** supaya pemilik memilih:
1. **1280 + rail + side chat Expand 640**
   - Varian A: rail tetap terbuka; kolom chat menyempit (tunjukkan lebar kolom nyata).
   - Varian B: rail tertutup otomatis saat side chat Expand dibuka bila kolom chat < 620px; tombol toggle rail tetap bisa membukanya (rail lalu menimpa/menyempitkan — tulis perilakunya di keterangan keadaan).
2. **Layar < 1280 (gambar di 1024)** dengan rail terbuka
   - Varian A: rail tetap mengambang di area chat (seperti 1280), kolom menyempit.
   - Varian B: rail menjadi panel overlay di atas kolom chat (tanpa menggeser kolom), tutup dengan Esc / klik luar.
- Ukuran, gap, warna, dan animasi ikut aturan seksi `side-chat` yang ada (`--insw`, `.ins`, `.side`). Tambah tombol keadaan (pola mockup) untuk berpindah antar keadaan/varian.

**Uji / bukti:**
- `node scripts/mockup-spec.mjs`, lalu tes determinisme spec (lihat `p0-5-mockup-spec.md`) hijau.
- Render PNG: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section side-chat --only mockup --widths 1024,1280 --themes light,dark --out <folder sementara>`; salin PNG keadaan baru ke `docs/status/uji-14b/p5-8a/`.
- `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe services/agent/test_docs_sync.py` OK.

**Selesai bila:** dua keadaan × dua varian tergambar di seksi `side-chat`, terang + gelap; PNG di repo; spec dibangun ulang; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual lain yang tidak diatur;
- perlu mengubah seksi mockup selain `side-chat`;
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B (shell P5). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran visual dan satu-satunya berkas mockup (semua keadaan terpusat di sana); PR mockup tidak di-merge sebelum pemilik menyetujui screenshot (pola: PR 336). 5.8 (PR 337) sudah merge; setelah mockup ini disetujui, penerapannya dibuat sebagai sub-phase terpisah. Sesi 5.6 (toolbar) mungkin berjalan paralel di kode aplikasi; sesi ini tidak menyentuh kode. Main chat (Opus) mengorkestrasi dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08 — masukan pemilik (PR 338)
Pemilik: "Tampilan dan fungsi banyak yang bug." 1024 = varian B (rail overlay), varian A 1024 dihapus. 1280 + Expand 640: belum dipilih; perbaiki A dan B lalu pemilik memilih ulang. Bug dari PNG: logo W tanpa kotak biru; 1280 A kolom 100px merusak tata letak; 1280 B pil Chapters menimpa konten; overlay 1024 bingkai ganda; ikon header tab side chat 380px berdesakan. Audit fungsi semua tombol keadaan lewat CDP, daftar bug + perbaikan di Status PR. Pemilik melihat ulang sebelum merge.

### 2026-11-08 — keputusan pemilik (final)
1280 + Expand 640 = varian B (rail tertutup otomatis); varian A dihapus. 1024 = overlay. Pemilik menyetujui merge PR 338 oleh main chat setelah varian A dihapus dan CI hijau. Penerapan di kode = sub-phase 5.8b.
