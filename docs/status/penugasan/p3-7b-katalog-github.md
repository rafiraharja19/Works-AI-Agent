# 14b 3.7b Entri katalog MCP GitHub (G4-1)

- Nama sesi: `p3-7b-katalog-github`
- Id sesi: `local_444e5c9f-03ed-4496-92c1-917d96bb8b94`
- Dimulai: 2026-11-08
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p3-7b-katalog-github-317a21`
- Batch: 4A gelombang 1 (bersama 4.2 dan 4.3)
- PR: [#329](https://github.com/rafiraharja19/Works-AI-Agent/pull/329) (MERGED)

## Brief

Kerjakan sub-phase **3.7b Entri katalog MCP GitHub** (backend saja). PR ini punya **titik berhenti keamanan**: pemilik meninjau sebelum merge.

Langkah awal: `git fetch origin`, kerja di branch worktree ini dari `origin/main`. Baca `CLAUDE.md`, bagian "3.7b" di `docs/design/rencana-gelombang-4-pasca-audit.md`, §3.7 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, dan brief 3.7 di `docs/status/penugasan/p3-7-github-pr.md` (konteks: deteksi manual, `catalog_id=None`).

**Berkas:**
- `services/agent/catalog/curated.json` (format `{version, items}`; tiru entri lain, termasuk field integritas/pin);
- `services/agent/github_status.py` (3.7): deteksi juga mengenali `catalog_id` entri baru; saat GitHub belum terhubung, kembalikan `{"github":"not_connected","catalog_id":"<id entri>"}`;
- tes katalog (validasi entri; lihat `catalog_verify.py` dan tes katalog yang ada) dan tes deteksi 3.7.

**Logika:**
1. Server: MCP GitHub resmi `github/github-mcp-server`. Pin versi, dan isi field integritas (`tree_hash` atau sejenisnya) mengikuti format entri katalog lain.
2. Token `GITHUB_PERSONAL_ACCESS_TOKEN` lewat penyimpanan rahasia yang sudah ada; tidak pernah di argumen atau log.
3. Batasi ke mode baca: opsi read-only server (mis. `--read-only` / `GITHUB_READ_ONLY`) dan toolset minimum (PR, status/check runs, repo).
4. `read_tools` hanya berisi tool baca yang dipakai 3.7 (`pull_request_read`, dan tool status yang dipakai `github_status.py`).
5. Deteksi 3.7 mengembalikan `catalog_id` entri ini saat GitHub belum terhubung. Deteksi manual (paket `server-github` / `github-mcp-server`) tetap jalan.
6. Tidak menambah rute. Bila ternyata perlu rute, hitung ulang `EXPECTED_CONTRACT_SHA256` di `services/agent/test_route_inventory.py` dan catat di PR.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` → 0 gagal. Venv worktree belum ada: pakai `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`.
- Tes katalog: entri baru lolos validasi; `read_tools` tidak memuat tool tulis.
- Tes deteksi: not_connected memuat `catalog_id` baru; terpasang lewat katalog dikenali sebagai GitHub.

**Tinjauan keamanan (wajib di badan PR, bagian sendiri):**
- sumber dan versi server, cara pin, dan nilai integritas;
- scope token yang disarankan (fine-grained, read-only: Pull requests read, Commit statuses read, Contents read / Metadata);
- daftar tool yang diizinkan, dan cara mode baca ditegakkan (flag server + `read_tools`);
- hal yang tidak bisa dibatasi (mis. token bisa dipakai tool lain bila server mengabaikan flag).

**Selesai bila:** tes katalog dan tes deteksi 3.7 hijau; suite offline 0 gagal; tinjauan keamanan ada di PR.

**Titik berhenti (berhenti dan lapor ke main chat):**
- server resmi tidak bisa dibatasi ke mode baca;
- format katalog butuh field atau mekanisme baru (mis. penyimpanan token belum mendukung entri ini);
- butuh migrasi;
- lebih dari 2 berkas di luar brief.

**Aturan:**
- Jangan sentuh DB nyata: tes memakai `WORKS_DATA_DIR` sementara.
- Jangan jalankan server GitHub dengan token nyata, dan jangan minta token ke pemilik.
- Stage path eksplisit (jangan `git add -A`). Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status** (uji: perintah + angka, beda tersisa, berkas di luar brief) dan bagian **Tinjauan keamanan**. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit. 3.7 (PR 321) mendeteksi server GitHub yang dipasang manual dan membaca PR + status CI lewat tool baca; `catalog_id` selalu `None` karena katalog belum punya entri GitHub. Keputusan pemilik G4-1 (2026-11-08): entri katalog dikerjakan di 3.7b, sebelum 6.2 (tombol "Connect GitHub"), dan pemilik meninjau keamanannya di PR. Main chat (Opus) memantau CI; merge hanya setelah pemilik menyetujui. Balas bahasa Indonesia, ringkas.

## Keputusan pemilik

### 2026-11-08
Tinjauan keamanan PR 329 disetujui pemilik: merge bila CI hijau.
