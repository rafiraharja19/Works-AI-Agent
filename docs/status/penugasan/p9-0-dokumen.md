# 14b 9.0 Dokumen P9 (Appearance + Notifications)

- Nama sesi: `p9-0-dokumen`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-0-dokumen`
- Batch: P9
- PR: (belum)

## Brief

Kerjakan sub-phase **9.0 Dokumen P9** (hanya dokumen, tanpa kode).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §P9 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`; keputusan K7 dan K14 di dokumen yang sama;
- PR 211 (`gh pr view 211`, branch `fase-14b-rencana-pra-eksekusi`): `docs/design/rencana-14b-17.md` (rencana 17a–17l);
- mockup 0.4 (Appearance + Notifications): `docs/status/uji-14b/p0-4/` dan seksi terkait di `docs/design/mockup-14b-spec/`;
- format brief contoh: `docs/status/penugasan/p8-2e-automations.md`.

**Tugas:**
1. Salin rencana 17a–17l dari PR 211 ke main sebagai `docs/design/rencana-14b-21.md` (14b.21a–l), dengan penyesuaian:
   - 17j dibuang (duplikat 14b.12f), dengan satu baris catatan;
   - 17k mengikuti K14 (Notifications);
   - `lib/code-surface.ts` diberi nama lain karena bentrok dengan berkas yang sudah ada (cek `apps/ui/src/lib/`); catat nama barunya.
2. Pecah tiap butir menjadi usulan sub-phase 9.1 … 9.n di dokumen yang sama: tiap butir memuat berkas, acuan mockup (seksi/keadaan), logika, uji (termasuk Electron bila UI), kriteria selesai, titik berhenti, model usulan (Sonnet medium; Haiku medium untuk butir mekanis), dan urutan/bergantungan (berkas yang sama = berurutan).
3. Tandai butir yang tidak digambar mockup 0.4 sebagai "butuh keputusan pemilik" (jangan memutuskan sendiri).
4. Jangan menutup PR 211; main chat menutupnya setelah pemilik menyetujui pecahan.

**Uji:** `cd services/agent && .venv/Scripts/python.exe -m unittest test_docs_sync` (atau venv utama) lulus.

**Selesai bila:** PR dokumen berisi `rencana-14b-21.md` dengan pecahan 9.1 … 9.n siap ditinjau main chat.

**Titik berhenti:** isi PR 211 bertentangan dengan mockup 0.4 atau K7/K14 → catat di dokumen dan lapor; jangan mengubah keputusan lama.

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b perbaikan pasca-audit. Gelombang 5 (P7, P8 Settings) selesai. P9 = Appearance dan Notifications (dari PR 211, 14b.21, K7). Sub-phase ini hanya memindah dan memecah rencana; main chat meninjau pecahannya sebelum ada implementasi. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
