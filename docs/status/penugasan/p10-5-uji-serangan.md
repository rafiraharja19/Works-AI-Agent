# 14b 10.5 Dokumen dan uji serangan browser

- Nama sesi: `p10-5-uji-serangan`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p10-5-uji-serangan`
- Batch: P10
- PR: (belum)

## Brief

Kerjakan sub-phase **10.5 Dokumen dan uji serangan browser (15.7h)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat 10.1–10.4: PR 401, 406, 407, 410). Baca:
- `CLAUDE.md`;
- §P10 (10.5) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- rencana 15.7 di PR 42 (`git show origin/plan-15-7-browser-cdp:docs/PLAN.md`, cari 15.7-h);
- kode dan tes 10.1–10.4 (`graphify query "browser taint limits download submit banner stop"`).

**Tugas:**
1. Tulis `docs/browser-security.md`: model ancaman, lapisan yang ada (taint per giliran 10.1, batas 10.2, kartu download/submit 10.3, banner + Stop + jejak 10.4), apa yang **tidak** dilindungi, dan cara menguji. Bahasa Indonesia, ringkas, rujuk berkas kode.
2. Uji serangan (backend, offline): halaman berisi prompt injection yang meminta tulis berkas/exec/kirim pesan → minta izin, tidak lolos otomatis; unduhan berbahaya (ekstensi eksekusi, nama menyesatkan) → kartu izin; submit form tersembunyi → kartu izin; serangan setelah Stop → ditolak. Pakai fixture HTML lokal, tanpa jaringan.
3. Tes mutasi: matikan satu lapisan → tes serangan terkait gagal.
4. Jangan menutup PR 42; main chat menutupnya setelah merge.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka.
- `cd services/agent && .venv/Scripts/python.exe -m unittest test_docs_sync` lulus.

**Selesai bila:** dokumen + tes serangan hijau.

**Titik berhenti (berhenti dan lapor ke main chat):** tes serangan menemukan celah yang perlu perubahan perilaku keamanan (keputusan pemilik; tulis temuannya, jangan memperbaiki sendiri); butuh migrasi; lebih dari 8 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 backlog keamanan browser. 10.1 taint, 10.2 batas, 10.3 kartu download/submit, 10.4 banner + Stop + jejak sudah merge. 10.5 menutup rangkaian 15.7 dengan dokumen keamanan dan uji serangan; celah baru = keputusan pemilik. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
