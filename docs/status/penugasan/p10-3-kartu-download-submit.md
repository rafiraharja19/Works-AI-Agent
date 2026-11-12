# 14b 10.3 Kartu download dan submit (15.7e)

- Nama sesi: `p10-3-kartu-download-submit`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p10-3-kartu-download-submit`
- Batch: P10
- PR: (belum)

## Brief

Kerjakan sub-phase **10.3 Kartu download dan submit (15.7e)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat 10.1 PR 401 dan 10.2 PR 406). Baca:
- `CLAUDE.md`;
- §P10 (10.3) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- rencana 15.7 di PR 42 (`git show origin/plan-15-7-browser-cdp:docs/PLAN.md`, cari 15.7);
- `services/agent/browser_control.py` (10.2), jalur izin yang ada, dan kartu izin 7.3 (`apps/ui/src/components/question-card/question-card.tsx`).

**Logika (acuan §10.3):**
- Unduhan berkas dan submit form oleh agen di browser selalu lewat kartu izin (komponen 7.3), di semua mode termasuk Auto dan `personal`.
- Kartu menampilkan: untuk unduhan, URL sumber, nama berkas, dan ukuran bila diketahui; untuk submit, URL tujuan dan nama field (nilai field yang sensitif seperti password disamarkan).
- Tolak → aksi tidak dijalankan dan agen diberi tahu. Dicatat ke audit aksi.
- Tanpa migrasi. Bila tampilan kartu butuh keadaan yang tidak digambar mockup 0.2, berhenti dan lapor (mockup sisipan).

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka; tes baru unduhan/submit butuh izin di Auto dan `personal`, tolak tidak menjalankan aksi, nilai sensitif disamarkan, audit tercatat; tes mutasi.
- Bila UI diubah: `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree), dan uji Electron kartu terang + gelap 1280/1712 dengan screenshot di `docs/status/uji-14b/p10-3/`.

**Selesai bila:** tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):** butuh migrasi; keadaan kartu yang tidak digambar mockup; keputusan keamanan baru (mis. pengecualian domain); lebih dari 8 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 backlog non-UI. 10.1 taint dan 10.2 batas browser sudah merge. 10.3 mewajibkan kartu izin untuk unduhan dan submit form oleh agen; 10.4 banner dan 10.5 uji serangan menyusul. Keputusan keamanan baru = pemilik. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
