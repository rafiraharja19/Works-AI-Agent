# 14b 9.8a Mockup sorotan baris kode

- Nama sesi: `p9-8a-mockup-sorotan`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-8a-mockup-sorotan`
- Batch: P9 jalur A
- PR: (belum)

## Brief

Kerjakan sub-phase **9.8a mockup sisipan sorotan baris kode** (keputusan pemilik 2026-11-11 atas PR 421).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian 9.8 di §11 dan §12;
- `docs/design/apple-design.md`, lembar `docs/design/mockup-14b-spec/settings.md` dan `chat-stream.md` (mockup menang; nilai tanpa token memakai token terdekat);
- PR 421 (`gh pr diff 421`, `gh pr view 421`): `CodeView` kini menyorot baris (`highlightLines`, `focusLine`) dengan warna sorotan bawaan tema kode ditambah garis kiri. Mockup tidak menggambarnya, jadi pemilik minta mockup dulu.
- Contoh pola mockup sisipan: `docs/status/penugasan/p9-5a-mockup-dropdown-font.md`.

Hanya mockup dan lembar spesifikasi, tanpa kode aplikasi.
- Tambahkan keadaan baru di `docs/design/mockup-14b.html` (seksi yang memuat blok kode chat; bila tidak ada, seksi `settings` Appearance kartu Code). Isinya: blok kode dengan nomor baris dan 2–3 baris tersorot (rentang), satu baris `focusLine`, terang dan gelap, memakai tema Claude Light/Dark.
- Gambar **dua varian berdampingan** supaya pemilik bisa memilih: (A) latar sorotan tema + garis kiri 2px warna aksen; (B) latar sorotan tema saja. Beri label A/B dengan tombol `.ctl` per keadaan.
- Perbarui `docs/design/mockup-14b-spec/` lewat `node scripts/mockup-spec.mjs`; tes determinisme harus lulus.
- Render terang + gelap, 1280 dan 1712, dengan `cd apps/desktop && node scripts/gerbang-mockup.mjs ... --only mockup` ke `docs/status/uji-14b/p9-8a/`.
- PR berhenti di **persetujuan pemilik atas tampilan**. Main chat menunjukkan render ke pemilik. Setelah pemilik memilih, varian yang tidak dipilih dihapus di PR yang sama.

**Uji:**
- Tes determinisme lembar spesifikasi lulus; `test_docs_sync` lulus.
- Render keadaan baru terang + gelap, 1280/1712.

**Titik berhenti:** keputusan visual lain yang tidak diatur mockup; berkas jauh melebihi daftar. Berhenti dan lapor ke main chat.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance. 9.8 (PR 421) membuat `CodeView` di atas mesin Shiki. Sorotan baris tidak digambar di mockup, jadi pemilik minta mockup sisipan dulu, sebelum PR 421 di-merge. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) menunjukkan render ke pemilik. Balas bahasa Indonesia, ringkas.

## Catatan main chat
