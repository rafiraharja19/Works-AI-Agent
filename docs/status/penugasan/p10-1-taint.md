# 14b 10.1 Taint per giliran (15.7c)

- Nama sesi: `p10-1-taint`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p10-1-taint`
- Batch: P10 (paralel P9)
- PR: (belum)

## Brief

Kerjakan sub-phase **10.1 Taint per giliran (15.7c)** di backend (`services/agent`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §P10 (10.1) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- rencana 15.7 di PR 42 (`gh pr view 42`; branch `plan-15-7-browser-cdp`, `git show origin/plan-15-7-browser-cdp:docs/PLAN.md`, cari 15.7);
- kode izin yang ada: cari dengan `graphify query "permission approval smart approval auto mode"` dan `zvec_grep_search` (root repo) untuk "auto mode approval", "browser tool", "web fetch".

**Logika (acuan §10.1):**
- Konten dari browser/web (hasil tool browser, web fetch, web search) menandai giliran berjalan sebagai "tainted".
- Pada giliran tainted, aksi tulis/exec/kirim (tulis berkas, perintah shell, `execute_code`, kirim pesan/email, aksi kanal) selalu meminta izin lewat kartu persetujuan yang ada, termasuk di mode Auto dan izin yang biasanya lolos otomatis.
- Taint berlaku per giliran (reset di giliran pengguna berikutnya). Catat ke audit aksi.
- Tanpa migrasi: simpan status taint di state giliran yang sudah ada.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka.
- Tes baru: injeksi dari halaman (hasil browser berisi perintah) → aksi tulis/exec/kirim meminta izin di mode Auto; giliran tanpa konten web tetap seperti semula; taint reset di giliran berikutnya. Tes mutasi: matikan penanda taint → tes gagal.

**Selesai bila:** tes hijau, termasuk tes injeksi.

**Titik berhenti (berhenti dan lapor ke main chat):**
- butuh migrasi;
- perubahan mengubah perilaku izin di luar giliran tainted;
- desain 15.7c di PR 42 bertentangan dengan kode sekarang (keputusan keamanan = pemilik);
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b perbaikan pasca-audit. Gelombang 5 (P7, P8 Settings) selesai. P10 = backlog non-UI. 10.1 menandai giliran yang memuat konten web sebagai tainted sehingga aksi berisiko selalu meminta izin. 10.2–10.5 (batas browser, kartu download/submit, banner, uji serangan) menyusul berurutan. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
