# 14b 3.7 GitHub connector dan status PR

- Nama sesi: `p3-7-github-pr`
- Id sesi: `local_bd12b732-632e-4197-9a87-8b3479e29879`
- Dimulai: 2026-11-08T01:50:26.293Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p3-7-github-pr-05a41c`
- PR: [#321](https://github.com/rafiraharja19/Works-AI-Agent/pull/321) (MERGED)
- Aktivitas terakhir: 2026-11-08T02:05:54.365Z
- Diarsipkan: tidak

## Brief

Kerjakan sub-phase **3.7 GitHub connector dan status PR** (backend saja).

Langkah awal: `git fetch origin`, kerja di branch worktree ini dari `origin/main`. Baca `CLAUDE.md`, lalu §3.7 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, dan `docs/design/rencana-gelombang-3-pasca-audit.md`.

**Berkas:** `services/agent` → `mcp_manager.py` (deteksi), router info Git dari 3.5/3.6 (endpoint baru atau field baru), tes dengan MCP palsu. Bila menambah rute, hitung ulang `EXPECTED_CONTRACT_SHA256` di `services/agent/test_route_inventory.py`.

**Logika:**
1. Cari server MCP terpasang yang dikenali sebagai GitHub: id katalog GitHub, atau perintah/paket server GitHub resmi.
2. Bila tidak ada → `{github:"not_connected", catalog_id}`.
3. Bila ada dan `repo` + `branch` diketahui: panggil tool daftar PR dengan filter `head=<owner>:<branch>`, `state=open`. Ambil nomor, judul, URL. Ambil juga status CI (combined status / check runs) bila tool-nya tersedia.
4. Cache 60 detik. Galat MCP → `{github:"error"}`, API tidak jatuh.

**Selesai bila:** tes not_connected / tanpa PR / PR + CI hijau / galat; `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (venv worktree: bila belum ada, pakai `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe`).

**Titik berhenti (berhenti dan lapor ke main chat):**
- MCP GitHub di katalog tidak punya tool daftar PR atau status. Bagian status CI ditunda, dan alasannya dicatat.
- Ada keputusan keamanan baru, mis. token, scope, atau pemanggilan tool tulis.
- Butuh migrasi.
- Lebih dari 2 berkas di luar brief.

**Aturan:**
- Jangan sentuh DB nyata: tes memakai `WORKS_DATA_DIR` sementara.
- Stage dengan path eksplisit.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Python memakai LF.
- Push branch, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: hasil uji (perintah + angka), beda tersisa, berkas di luar brief. Badan diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila PR konflik, merge biasa `origin/main` (tanpa rebase atau force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, dan sisa beda.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 3 rencana perbaikan pasca-audit. Rencana induk: `docs/design/rencana-perbaikan-pasca-audit-14b.md` (bagian "Aturan kerja tiap sub-phase" dan §3.7). Urutan/aturan gelombang 3: `docs/design/rencana-gelombang-3-pasca-audit.md` (batch 3C). Sudah di main: 3.5 (router info Git, `worktrees.py`) dan 3.6 (ganti branch/worktree, router yang sama). Main chat (Opus) mengorkestrasi dan merge; sesi ini hanya implementasi sampai PR. Balas dalam bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 

Pemilik memilih "A: deteksi manual dulu". Kerjakan A:
- deteksi server GitHub yang dipasang manual: command/paket `@modelcontextprotocol/server-github` atau `github-mcp-server`;
- daftar PR + status CI, hanya lewat tool baca;
- cache 60 dtk;
- galat menghasilkan `{github:"error"}`;
- tes MCP palsu;
- `catalog_id=null`.

Jangan tambah entri di `curated.json`. Catat di bagian Status PR bahwa entri katalog GitHub menunggu keputusan pemilik (PR terpisah). Aturan lain sesuai brief.

### 2026-11-08T01:52:44.498Z

Pemilik memilih "A: deteksi manual dulu". Kerjakan A:
- deteksi server GitHub yang dipasang manual: command/paket `@modelcontextprotocol/server-github` atau `github-mcp-server`;
- daftar PR + status CI, hanya lewat tool baca;
- cache 60 dtk;
- galat menghasilkan `{github:"error"}`;
- tes MCP palsu;
- `catalog_id=null`.

Jangan tambah entri di `curated.json`. Catat di bagian Status PR bahwa entri katalog GitHub menunggu keputusan pemilik (PR terpisah). Aturan lain sesuai brief.
