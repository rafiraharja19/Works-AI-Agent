# 14b T4 Suite backend macet 20 menit

- Nama sesi: `t4-suite-macet`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-t4-suite-macet`
- Batch: 4B (sisipan; tes goyah)
- PR: (belum)

## Brief

Kerjakan sub-phase **T4: suite offline backend kadang macet sampai `faulthandler` timeout 20 menit di CI** (hanya tes/infrastruktur tes, kecuali akar ada di kode).

Langkah awal: `git fetch origin`, reset branch ke `origin/main`. Baca `CLAUDE.md`, `docs/status/penugasan/t3-supervisor-goyah.md` (contoh), `services/agent/run_offline_tests.py`.

**Gejala (dua kejadian, PR berbeda, rerun lulus):**
1. CI PR 340: macet di `test_work_mode` `setUp` → `db.reset`, dengan thread `catalog-git` masih hidup.
2. CI PR 344 (job 128787878495, run 42499146697): `Timeout (0:20:00)!`. Dump thread menunjukkan `asyncio_0` sedang di `test_stream_offload.py:540` (`readable`, `time.sleep(1.0)`, dipanggil dari `stream_response.py:1133 _prepare_chat_stream`). Thread utama ada di `asyncio windows_events _poll`, dan `catalog-git_0` / `run-io_0` menganggur. Tes: `test_preparation_and_readability_run_in_one_worker_preserving_order`.

Ambil log lengkap: `gh api repos/rafiraharja19/Works-AI-Agent/actions/jobs/128787878495/logs --allow-escape-sequences`, lalu bagian sesudah `Timeout (0:20:00)` (semua thread). Cari log PR 340 lewat `gh run list --branch <branch PR 340>` bila masih ada.

**Logika:**
1. Tentukan akar tiap kejadian dari dump thread: siapa menunggu siapa (lock DB, executor tunggal, event loop, thread latar yang tidak dihentikan antar tes).
2. Coba reproduksi lokal di bawah beban (suite penuh berulang, atau tes terkait diulang 20× paralel 4 proses).
3. Perbaiki akar (mis. teardown menghentikan executor/thread latar, tenggat pada await di tes), tanpa melonggarkan asersi, tanpa retry tes, dan tanpa sleep tetap baru.
4. Bila akar ada di kode produksi (mis. `db.reset` menunggu thread produksi, deadlock executor): berhenti dan lapor dulu.
5. Opsional bila kecil: pasang timeout per tes sehingga dump muncul lebih cepat dan menyebut nama tes. Catat di PR.

**Uji:** tes terkait 20/20 berturut dan 20/20 di bawah beban; `run_offline_tests.py` 0 gagal 3× berturut (venv worktree belum ada: `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`). Catat angka dan durasi.

**Titik berhenti:** akar di kode produksi; butuh migrasi; lebih dari 2 berkas di luar tes; tidak bisa direproduksi setelah upaya wajar (laporkan analisis dump + usulan).

**Aturan:**
- Jangan sentuh DB nyata.
- Jangan melonggarkan tes.
- Stage path eksplisit. Python LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: akar, uji (angka), beda tersisa. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`. Jangan merge. Jangan memantau CI dengan loop.
- Lapor: nomor PR, akar, angka uji.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. CI berjalan di runner self-hosted yang berbagi mesin dengan sesi uji Electron. Aturan pemilik: tes goyah diperbaiki lewat sub-phase T-n, tidak dilonggarkan (T1 PR 313, T2 PR 324, T3 PR 340). Pemilik menyetujui T4 setelah macet kedua (2026-11-08). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
Temuan awal sesi: suite tidak deadlock. Durasinya makin panjang (10,6 menit → 18 menit di PR 340 → sekitar 21 menit), sehingga melewati batas `faulthandler` 20 menit. Sesi sedang mengukur durasi per tes.

### 2026-11-09 — merge
PR 349 merge (abf79a8c), CI hijau. Akar: durasi suite bergantung beban mesin (7,6–20,3 menit). Batas job 45 menit tetap ada.
