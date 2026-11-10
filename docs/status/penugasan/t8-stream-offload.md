# 14b T8 Tes timing test_stream_offload

- Nama sesi: `t8-stream-offload`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-t8-stream-offload`
- Batch: 5A (sisipan; tes goyah)
- PR: [#378](https://github.com/rafiraharja19/Works-AI-Agent/pull/378)

## Brief

Kerjakan sub-phase **T8: tes timing backend `test_stream_offload` goyah**. Lingkupnya backend `services/agent`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- `docs/status/penugasan/t3-supervisor-goyah.md`, `t6-screenshot-cdp.md`, `t7-durasi-start-electron.md` (pola T-n);
- `services/agent/test_stream_offload.py` (`_responsive_responses`, batas 0,2 detik, baris ~463 dan ~556).

**Gejala (CI self-hosted, 2026-11-10):**
1. PR 370 (tidak menyentuh backend): `test_preparation_and_readability_run_in_one_worker_preserving_order (file_references=False)` gagal: `/health tertahan 0.236 detik` (batas 0,2). Jalan ulang lulus.
2. PR 373 (tidak menyentuh backend): tes yang sama gagal: `/health tertahan 1.016 detik`. Di log yang sama juga ada `[Errno 10048] error while attempting to bind on address ('127.0.0.1', 55617)` — periksa apakah terkait (port bentrok antar tes atau dengan proses lain di mesin).
3. Runner CI berbagi mesin (RAM 11,7 GB) dengan uji Electron sesi lain; beban CPU tinggi.

Log: `gh api repos/rafiraharja19/Works-AI-Agent/actions/jobs/<job>/logs --allow-escape-sequences`. Job PR 373: cari lewat `gh pr checks 373`.

**Logika:**
1. Pastikan apa yang diukur tes: apakah `/health` tertahan karena event loop diblok (bug nyata: kerja sinkron di loop) atau karena mesin lambat (tes mengukur waktu dinding).
2. Bila ada kerja sinkron yang memblok loop di kode produksi: perbaiki di kode produksi (pindah ke worker), itu memang tujuan tes.
3. Bila tes mengukur waktu dinding yang rentan beban: ubah cara ukur menjadi deterministik (mis. ukur apakah `/health` dijawab **sebelum** worker selesai, memakai event/urutan, bukan ambang waktu), tanpa melemahkan apa yang dibuktikan tes.
4. Errno 10048: bila port dipilih acak/tetap, pakai port bebas dari OS (port 0) di satu helper.

**Aturan tes goyah (pemilik):**
- Jangan menaikkan batas 0,2 detik.
- Jangan menambah retry atau skip.
- Tes harus tetap gagal bila event loop benar-benar diblok (buktikan dengan mutasi sementara: blok loop, tes harus gagal; lalu kembalikan).

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal.
- Tes `test_stream_offload` 20× berturut-turut lulus, juga di bawah beban CPU buatan (mis. proses Python sibuk di semua inti) — catat angkanya.
- Bukti mutasi (loop diblok → gagal).

**Titik berhenti:**
- butuh migrasi;
- perbaikan menyentuh lebih dari 4 berkas produksi;
- tidak bisa direproduksi setelah upaya wajar: laporkan analisis dan usulan.


**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (beberapa sesi berjalan paralel; batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang bila UI, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya di Status PR. Nilai tanpa token memakai token terdekat. Berat huruf 500 diizinkan (keputusan pemilik G5-5).
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Tes goyah diperbaiki lewat sub-phase T-n tanpa melonggarkan tes (T1 PR 313 sampai T7 PR 371). Pemilik memutuskan 2026-11-10: T8 dibuat bila `test_stream_offload` gagal lagi; gagal kedua terjadi di PR 373. CI berjalan di runner self-hosted yang berbagi mesin dengan uji Electron. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 378 merge (3a0d3f24). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
