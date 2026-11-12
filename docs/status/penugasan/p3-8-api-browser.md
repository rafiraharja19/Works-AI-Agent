# P3.8 API memunculkan browser

- Nama sesi: `p3-8-api-browser`
- Id sesi: `local_b49c1816-bce6-4aaf-b711-253c8480f9b5`
- Dimulai: 2026-11-07T23:42:49.817Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p3-8-api-browser-d785db`
- PR: [#318](https://github.com/rafiraharja19/Works-AI-Agent/pull/318) (MERGED)
- Aktivitas terakhir: 2026-11-08T01:27:08.468Z
- Diarsipkan: tidak

## Brief

Sub-phase **3.8 — API memunculkan browser** (spesifikasi: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §3.8).

**Berkas:** modul browser Playwright/CDP yang ada (cari dengan `graphify query "browser session playwright cdp"` atau `git grep -n "bringToFront\|setWindowBounds\|chromium"`), router, tes.

**Logika:** `POST /api/browser/show`:
- bila sesi browser belum ada, buat dengan mode bawaan yang berlaku (ikuti pengaturan yang sudah ada, jangan menambah opsi baru);
- bawa jendela ke depan (CDP `Browser.setWindowBounds` dengan `windowState: "normal"` / `Page.bringToFront`);
- kembalikan `{started, mode}` (`started` = true bila sesi baru dibuat);
- galat Playwright/CDP menghasilkan respons galat terstruktur, tanpa menjatuhkan server.

**Selesai bila:** tes dengan browser palsu (sesi belum ada → dibuat; sesi ada → hanya dibawa ke depan; galat → respons galat); `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` = 0 gagal (buat venv worktree bila belum ada); bila rute baru mengubah `EXPECTED_CONTRACT_SHA256` di `test_route_inventory.py`, perbarui dan catat. Uji manual di demo (`npm run demo:semua`, `WORKS_DATA_DIR` sementara) bila browser lokal tersedia; bila tidak, catat di PR.

**Titik berhenti:** perlu mode/pengaturan baru, atau tugas lebih besar dari brief → berhenti, tanya main chat.

**Aturan:**
- `git fetch origin`; branch worktree ini dari `origin/main`. Python LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.
- PR ke `main`; badan PR bagian **Status**: uji (perintah + angka), beda tersisa, berkas di luar brief.
- **Jangan** ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge sendiri, jangan pantau CI dengan loop. Lapor setelah push. Konflik: merge `origin/main` biasa.
- Jangan push ke main; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite) di D:\VSCode\Works-AI-Agent. Fase 14b, rencana perbaikan pasca-audit (docs/design/rencana-perbaikan-pasca-audit-14b.md), gelombang 3 batch 3B, lajur backend. Keputusan pemilik K6: tombol browser (globe) di toolbar memunculkan jendela browser agen. Modul browser Playwright/CDP sudah ada sejak 19.10b. UI tombolnya dikerjakan di sub-phase lain; sesi ini hanya API backend. Main chat (Opus) mengorkestrasi dan merge. Jawab dalam Bahasa Indonesia.

## Pesan lanjutan dari main chat

### 

CI PR 318 hijau, tapi sekarang konflik setelah PR 317 (3.6, rute git/switch + git/worktree) dan 315 di-merge ke main. Kemungkinan bentrok di `EXPECTED_CONTRACT_SHA256` (`test_route_inventory.py`) dan `docs/api-endpoints.md`. Gabungkan `origin/main` dengan merge biasa (tanpa rebase/force push), hitung ulang sha kontrak dengan rute dari kedua sisi, jalankan `run_offline_tests.py` = 0 gagal, push, lapor. Jangan merge.

### 2026-11-08T01:13:07.209Z

CI PR 318 hijau, tapi sekarang konflik setelah PR 317 (3.6, rute git/switch + git/worktree) dan 315 di-merge ke main. Kemungkinan bentrok di `EXPECTED_CONTRACT_SHA256` (`test_route_inventory.py`) dan `docs/api-endpoints.md`. Gabungkan `origin/main` dengan merge biasa (tanpa rebase/force push), hitung ulang sha kontrak dengan rute dari kedua sisi, jalankan `run_offline_tests.py` = 0 gagal, push, lapor. Jangan merge.
