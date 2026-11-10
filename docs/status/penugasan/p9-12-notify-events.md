# 14b 9.12 NOTIFY_EVENTS dan kunci notifikasi

- Nama sesi: `p9-12-notify-events`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-12-notify-events`
- Batch: P9 jalur B
- PR: (belum)

## Brief

Kerjakan sub-phase **9.12 verifikasi dan normalisasi `NOTIFY_EVENTS` (14b.21h)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat PR 398). Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.12** di §11 (berkas, mockup, logika, uji, selesai bila, titik berhenti), §3–§7 untuk konteks, dan §12 keputusan pemilik 2026-11-11;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan lembar `docs/design/mockup-14b-spec/settings.md` (mockup menang; nilai tanpa token memakai token terdekat).

Jalur B pertama, paralel dengan Jalur A. Termasuk kunci `quietHours` dan `notifyTelegram` (keputusan pemilik §12).

**Uji:**
- `cd apps/desktop && node --test test/units.test.mjs`, dengan angka (kunci asing ditolak, bawaan benar, `settings.json` lama tetap terbaca).
- Bila menyentuh `apps/ui`: typecheck, lint, vitest dengan angka.

**Titik berhenti:** seperti di `docs/design/rencana-14b-21.md` untuk 9.12, ditambah: butuh migrasi; keputusan visual yang tidak diatur mockup; berkas jauh melebihi daftar. Berhenti dan lapor ke main chat.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md` (PR 398). 9.12 menormalkan kategori notifikasi desktop (4 → 10) plus kunci jam tenang dan Telegram global; 9.13 IPC menyusul. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
