# 14b T3 Tes supervisor goyah (status antara)

- Nama sesi: `t3-supervisor-goyah`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-t3-supervisor-goyah`
- Batch: 4B (sisipan; tes goyah)
- PR: (belum)

## Brief

Kerjakan sub-phase **T3: tes goyah `test_supervisor_host`** (backend, hanya berkas tes kecuali akar masalah ada di kode).

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Baca `CLAUDE.md`, dan contoh tes goyah sebelumnya: `docs/status/penugasan/t1-tes-goyah.md`, `t2-chat16-goyah.md`.

**Gejala (CI PR 338, dua kali berturut, PR itu hanya dokumen/mockup):**
```
FAIL: test_child_process_handles_a_request_through_the_shared_database (test_supervisor_host.RealChildProcessTests...)
AssertionError: 'diproses' != 'ditolak'
```

**Dugaan akar (main chat):** `services/agent/test_supervisor_host.py:156-162` keluar dari loop tunggu begitu status bukan `"baru"`. Status `"diproses"` (status antara; lihat `ACTIVE_STATUSES` di `services/agent/store/skill_requests.py:16`) ikut menghentikan loop, sehingga tes membaca status antara, bukan status akhir `"ditolak"`. Di mesin sibuk (runner bersama sesi Electron), jendela `"diproses"` lebih lebar.

**Berkas:**
- `services/agent/test_supervisor_host.py`;
- bila akar ternyata di kode (mis. status tidak pernah final, atau transisi salah) — `services/agent/supervisor/skill_worker.py` / `store/skill_requests.py`: berhenti dan lapor dulu.

**Logika:**
1. Pastikan dugaan: baca alur status di `supervisor/skill_worker.py` (baru → diproses → … → ditolak).
2. Loop tunggu berhenti hanya saat status keluar dari `ACTIVE_STATUSES` (status akhir), memakai konstanta itu (bukan daftar baru), dengan tenggat yang sama (90 dtk).
3. Asersi tetap `"ditolak"` (tidak dilonggarkan). Pesan galat asersi memuat status terakhir dan riwayat status yang terlihat, supaya kegagalan berikutnya bisa didiagnosis.
4. Jangan menambah sleep tetap atau retry tes.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe -m unittest test_supervisor_host -v` 10× berturut (venv worktree belum ada: `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`), dan 10× di bawah beban (mis. 4 proses paralel menjalankan tes yang sama, atau suite offline berjalan bersamaan). Catat angka.
- Reproduksi gagal sebelum perbaikan bila bisa (mis. memperlambat worker dengan mock jeda di status `diproses`) — tes regresi kecil boleh ditambah.
- `run_offline_tests.py` 0 gagal.

**Selesai bila:** tes stabil 10/10 + 10/10 di bawah beban; suite offline 0 gagal; akar dijelaskan di PR.

**Titik berhenti (berhenti dan lapor ke main chat):**
- akar ternyata di kode produksi (status tidak final / salah transisi);
- butuh migrasi;
- lebih dari 2 berkas di luar brief.

**Aturan:**
- Jangan sentuh DB nyata: tes memakai `WORKS_DATA_DIR` sementara (tes ini sudah begitu).
- Jangan melonggarkan tes.
- Stage path eksplisit (jangan `git add -A`). Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: akar masalah, uji (perintah + angka), beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, akar, angka uji.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B. CI berjalan di runner self-hosted yang berbagi mesin dengan sesi uji Electron, jadi tes yang bergantung waktu mudah goyah. Aturan pemilik: tes goyah diperbaiki lewat sub-phase T-n, tidak dilonggarkan (T1 PR 313, T2 PR 324). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-08
PR 340 merge. Akar terbukti: loop tunggu berhenti di status antara `diproses` (`skill_worker.py:242`); kini menunggu sampai status keluar dari `ACTIVE_STATUSES`, asersi `ditolak` tetap. CI pertama gagal karena suite macet 20 menit di `test_work_mode.setUp` (`db.reset`, thread `catalog-git` hidup) — tidak terkait; ulang hijau. Bila macet itu terulang: kandidat T4.
