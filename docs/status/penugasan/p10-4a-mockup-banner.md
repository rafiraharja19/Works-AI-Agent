# 14b 10.4a Mockup banner controlled

- Nama sesi: `p10-4a-mockup-banner`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p10-4a-mockup-banner`
- Batch: P10
- PR: (belum)

## Brief

Kerjakan sub-phase **10.4a Mockup sisipan banner "controlled" dan jejak aksi browser** (hanya mockup dan lembar spesifikasi, tanpa kode aplikasi). Pola 9.5a (PR 400).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat 10.1–10.3). Baca:
- `CLAUDE.md`;
- §P10 (10.4) di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- baris 15.7-g di rencana PR 42: `git show origin/plan-15-7-browser-cdp:docs/PLAN.md` (cari `15.7-g`): banner "Browser sedang dikendalikan" + tombol **Stop** (hentikan tugas, tutup sesi, lepas kendali); tabel jejak aksi (waktu, origin, aksi; tanpa isi form);
- `docs/design/apple-design.md`; contoh PR 400 (`gh pr view 400`) untuk pola mockup sisipan.

**Tugas:**
- Tambahkan keadaan baru di `docs/design/mockup-14b.html`, memakai komponen dan token yang sudah ada di mockup (banner/toast/rail/pane), teks UI bahasa Inggris:
  1. banner "Browser is being controlled by Works" dengan tombol Stop, di area chat saat tugas browser berjalan;
  2. jejak aksi (waktu, origin, aksi) yang dibuka dari rail, termasuk keadaan kosong.
- Letak/seksi dipilih yang paling dekat dengan pola mockup yang ada; catat alasannya di PR.
- Perbarui `docs/design/mockup-14b-spec/` lewat `node scripts/mockup-spec.mjs` (tes determinisme harus lulus).
- Render terang + gelap, 1280 dan 1712: `cd apps/desktop && node scripts/gerbang-mockup.mjs ... --only mockup` ke `docs/status/uji-14b/p10-4a/`.
- PR berhenti di **persetujuan pemilik atas tampilan**; main chat menunjukkan render ke pemilik.

**Uji:** tes determinisme lembar spesifikasi lulus; `test_docs_sync` lulus; render keadaan baru terang + gelap, 1280/1712.

**Titik berhenti:** butuh pola visual yang sama sekali tidak ada di mockup (keputusan visual = pemilik); berhenti dan lapor ke main chat.

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 backlog keamanan browser. 10.1 taint, 10.2 batas, 10.3 kartu download/submit sudah merge. 10.4 menambah banner "controlled" + tombol Stop + jejak aksi; mockup 14b belum menggambarnya, jadi 10.4a menggambar dulu dan pemilik menyetujui sebelum implementasi 10.4. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
