# 14b 10.2 Batas browser (15.7d)

- Nama sesi: `p10-2-batas-browser`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p10-2-batas-browser`
- Batch: P10
- PR: (belum)

## Brief

Kerjakan sub-phase **10.2 Batas browser (15.7d)** di backend (`services/agent`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat 10.1, PR 401). Baca:
- `CLAUDE.md`;
- §P10 (10.2) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- rencana 15.7 di PR 42 (`git show origin/plan-15-7-browser-cdp:docs/PLAN.md`, cari 15.7);
- kode browser/CDP dan audit aksi yang ada (cari dengan `graphify query "browser tool CDP tab action audit"`); keputusan 19.10b (mode `personal`) di `docs/PLAN.md`.

**Logika (acuan §10.2):**
- Batas: 5 tab, 30 detik per aksi, 100 aksi, 10 menit per sesi browser. Lewat batas → aksi ditolak dengan pesan jelas ke agen, sesi browser dihentikan bila batas sesi tercapai.
- Setiap pelanggaran batas dicatat ke audit aksi.
- Berlaku untuk semua mode, termasuk `personal` (perilaku 19.10b lain tetap).
- Nilai batas sebagai konstanta di satu tempat; tanpa setelan UI baru, tanpa migrasi.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka.
- Tes baru per batas (tab ke-6 ditolak, aksi > 30 dtk dihentikan, aksi ke-101 ditolak, sesi > 10 menit dihentikan memakai jam palsu), mode `personal` ikut dibatasi, audit tercatat. Tes mutasi: naikkan satu batas → tes gagal.

**Selesai bila:** tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- butuh migrasi;
- batas bertentangan dengan alur yang ada (mis. tugas terjadwal yang sah butuh > 100 aksi): keputusan keamanan = pemilik;
- lebih dari 8 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 backlog non-UI. 10.1 (taint) dan 10.6 (bersih berkas) sudah merge. 10.2 memberi batas pada sesi browser agen; 10.3–10.5 menyusul berurutan. Keputusan keamanan baru = pemilik. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
