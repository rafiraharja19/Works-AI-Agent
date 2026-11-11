# 14b 10.5b Tutup celah deteksi unduhan/submit

- Nama sesi: `p10-5b-celah-deteksi`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p10-5b-celah-deteksi`
- Batch: P10
- PR: (belum)

## Brief

Kerjakan sub-phase **10.5b Tutup celah deteksi unduhan dan submit browser** (keputusan pemilik 2026-11-11 atas temuan 10.5, PR 413).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Pastikan PR 413 sudah di main; bila belum, `git merge origin/claude/xenodochial-euler-6bc7f1` dan catat di PR. Baca:
- `CLAUDE.md`;
- `docs/browser-security.md` bagian "Yang tidak dilindungi" dan `services/agent/test_browser_attack.py` (PR 413);
- `risk_of` dan kartu izin 10.3 (`services/agent/browser_control.py`, `mcp_manager.py`; `graphify query "browser risk_of download submit approval"`).

**Celah yang ditutup (semua memicu kartu izin yang sudah ada, tanpa UI baru):**
1. Ekstensi berisiko tambahan: `.js .vbs .lnk .scr .hta .dll .sh .py .msix .reg` (daftar di satu konstanta).
2. Unduhan tanpa ekstensi di path: nama berkas dari query (`dl.php?f=x.exe`), path tanpa ekstensi (`/get/123`) diperlakukan sebagai unduhan tak dikenal → minta izin, trailing slash (`x.exe/`), dan percent-encoding (`x%2Eexe`) di-decode sebelum dicek. Bila nama dari `Content-Disposition` tersedia di titik deteksi, pakai juga.
3. Tombol `NumpadEnter` diperlakukan sama dengan `Enter` untuk submit.
4. Klik tombol bernama netral (Continue, Next, OK, Delete account, Transfer, Install, dan sejenisnya) **pada giliran tainted** (10.1) → minta izin. Giliran tidak tainted tetap seperti sekarang.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka.
- Tes serangan di `test_browser_attack.py` diperbarui: tiap celah di atas kini memicu kartu; kasus aman (berkas `.pdf`/`.png` biasa, klik di giliran tidak tainted) tetap lolos. Tes mutasi: hapus satu aturan → tes terkait gagal.
- Perbarui "Yang tidak dilindungi" di `docs/browser-security.md`; `test_docs_sync` lulus.

**Selesai bila:** tes hijau dan dokumen diperbarui.

**Titik berhenti (berhenti dan lapor ke main chat):** aturan baru memblokir alur sah yang sudah dites (mis. tugas terjadwal); butuh migrasi; butuh UI baru; lebih dari 6 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 keamanan browser. 10.1–10.4 sudah merge; 10.5 (PR 413) mendokumentasikan dan menguji serangan, lalu menemukan celah deteksi unduhan/submit. Pemilik memutuskan: merge 413, lalu 10.5b menutup celahnya. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
