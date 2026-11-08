# 14b T2 tes chat-16 goyah

- Nama sesi: `t2-chat16-goyah`
- Id sesi: `local_458c342a-2f15-49a7-888b-92a455aeed11`
- Dimulai: 2026-11-08T03:27:07.083Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-t2-chat16-goyah-dbf5fe`
- PR: [#324](https://github.com/rafiraharja19/Works-AI-Agent/pull/324) (MERGED)
- Aktivitas terakhir: 2026-11-08T04:07:33.858Z
- Diarsipkan: tidak

## Brief

Perbaiki tes Electron goyah **`apps/desktop/test/chat-16-lanjut-interaksi.mjs`** (sub-phase T2).

**Gejala di CI (PR 321, run 42437037390 percobaan 1):**
```
GAGAL pesan terkirim (stream terkendali terbuka)
GAGAL tidak ada galat skrip — Error: stream tiruan tidak terpasang (window.__ctl null) untuk frame todo_update
```
Log lengkap: `gh run view 42437037390 --attempt 1 --log-failed`.

**Langkah:**
1. `git fetch origin`, kerja dari `origin/main`. Baca `CLAUDE.md` dan §T1 di `docs/design/rencana-gelombang-3-pasca-audit.md`. Lihat juga diff PR 313 (`gh pr diff 313`) untuk tahu apa yang sudah diperbaiki T1.
2. Reproduksi: jalankan tes 10× berturut-turut dan 3× bersamaan (beban paralel), dengan `WORKS_DATA_DIR` sementara. Catat angka gagal.
3. Cari akar masalahnya. Dugaan awal: pesan dikirim sebelum stream tiruan terpasang (`window.__ctl` belum ada), atau stream sudah ditutup sebelum frame `todo_update` dikirim. Tes harus menunggu kondisi nyata (controller ada, permintaan stream sudah tercatat, elemen terlihat), bukan jeda waktu tetap.
4. Perbaiki tesnya atau helper bersama. Cakupan tidak boleh turun: tidak ada skenario yang dihapus atau dilonggarkan. Bila akarnya ternyata di kode aplikasi, berhenti dan lapor ke main chat.

**Selesai bila:** tes lulus 10/10 berturut-turut dan 3/3 bersamaan. Angka sebelum dan sesudah dicatat di badan PR.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: angka reproduksi sebelum/sesudah, akar masalah, berkas yang diubah. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Lapor ke main chat setelah push.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Pada gelombang 3, sub-phase T1 (PR 313, lihat §T1 `docs/design/rencana-gelombang-3-pasca-audit.md`) memperbaiki tes Electron goyah `activity-interaksi` dan `chat-16-lanjut-interaksi` dengan menunggu elemen, menghapus Enter ganda, memakai freePort, dan menghitung `APPROVAL_CARD.expires_at` saat kartu dikirim. Setelah itu `chat-16-lanjut-interaksi` masih gagal sekali di CI PR 321 (run 42437037390 percobaan 1, runner self-hosted `D:\actions-runner-2`) dan lulus setelah dijalankan ulang. CI memakai 2–3 runner self-hosted di mesin yang sama, jadi beban paralel tinggi. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.
