# 14b 10.4 Banner controlled dan jejak aksi

- Nama sesi: `p10-4-banner-jejak`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p10-4-banner-jejak`
- Batch: P10
- PR: (belum)

## Brief

Kerjakan sub-phase **10.4 Banner "controlled" + Stop + jejak aksi browser (15.7g)**, mengikuti mockup yang disetujui pemilik di 10.4a (PR 409, eff8aa01).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §P10 (10.4) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- baris 15.7-g di `git show origin/plan-15-7-browser-cdp:docs/PLAN.md` (Stop = hentikan tugas, tutup sesi, lepas kendali; jejak tanpa isi form; screenshot per aksi **tidak** dikerjakan di sini);
- mockup: `docs/design/mockup-14b.html` seksi `subagen`, keadaan "Browser dikendalikan" dan "Jejak aksi kosong"; render di `docs/status/uji-14b/p10-4a/`; lembar `docs/design/mockup-14b-spec/`;
- `docs/design/apple-design.md`;
- kode browser dan audit aksi dari 10.1–10.3 (`graphify query "browser_control session audit action limits"`).

**Logika:**
- Banner di atas composer selama sesi browser agen aktif: judul "Browser is being controlled by Works", origin + jumlah tab, tombol Stop.
- Stop: hentikan aksi berjalan, tutup sesi browser, lepas kendali; banner hilang. Pakai jalur stop/batal tugas yang ada bila cukup.
- Kartu rail "Browser activity": baris waktu / origin / aksi dari audit aksi yang ada (10.1–10.3), catatan "Form values are never recorded", keadaan kosong. Isi form tidak pernah ikut.
- Teks UI bahasa Inggris lewat `i18n.tsx`. Tanpa migrasi bila audit aksi sudah menyimpan data cukup.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka; tes baru: Stop menghentikan aksi berjalan dan menutup sesi; jejak tidak memuat isi form.
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree).
- Electron: banner muncul saat sesi browser (boleh tiruan/seed), Stop menghilangkan banner, kartu jejak berisi dan kosong; terang + gelap, 1280 dan 1712. Screenshot berdampingan dengan mockup di `docs/status/uji-14b/p10-4/`.

**Selesai bila:** tes hijau, uji Electron lulus, screenshot berdampingan lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):** butuh migrasi; audit aksi tidak menyimpan origin/aksi (butuh skema baru); keputusan visual di luar mockup; lebih dari 10 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 backlog keamanan browser. 10.1 taint, 10.2 batas, 10.3 kartu download/submit sudah merge; mockup banner dan jejak aksi (10.4a, PR 409) disetujui pemilik. 10.4 mengimplementasikannya; 10.5 dokumen + uji serangan menyusul. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
