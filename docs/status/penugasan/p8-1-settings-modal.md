# 14b 8.1 Wadah modal Settings (5C)

- Nama sesi: `p8-1-settings-modal`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p8-1-settings-modal`
- Batch: 5C
- PR: [#376](https://github.com/rafiraharja19/Works-AI-Agent/pull/376)

## Brief

Kerjakan sub-phase **8.1 Wadah modal Settings** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §8.1 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/settings.md`. Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/routes/settings.tsx`, wadah modal baru (pakai komponen dialog/overlay dan skala `--z-*` yang sudah ada), nav sementara memakai daftar pane yang ada, `i18n.tsx`, tes unit (`settings-panes.test.tsx` dan sejenisnya), skrip Electron baru `apps/desktop/test/p8-1-settings-modal-interaksi.mjs`.
- Isi pane tidak diubah. Urutan dan grup nav adalah 8.2a, sub-phase berikutnya.
- Jangan menyentuh berkas kolom chat (`question-card/`, `chat-composer.tsx`, `components/activity/`).

**Logika:**
- Acuan §8.1: overlay `rgba(0,0,0,.38)`; modal 900×600, radius 16, hairline-strong; nav 220px `--surface-1` dengan h3 15/500; grup `.grp` 11px muted; item `.it` 30px radius 8 13px, aktif `--surface-2` + hairline; header pane 52px dengan hairline bawah dan tombol × 28px; isi berpadding 16px 20px.
- URL Settings lama tetap bekerja dan membuka modal di pane yang sesuai.
- Esc dan × menutup modal dan kembali ke halaman sebelumnya. Fokus terkunci di dalam modal dan kembali ke pemicu saat ditutup.
- Jendela lebih kecil dari 900×600: modal menyusut dan isi bergulir, tanpa terpotong. Bila mockup diam soal ini, ikuti pola modal lain di Works dan catat.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Electron: semua pane lama terbuka di modal lewat nav dan lewat URL lama; uji keyboard (Tab terkunci, Esc menutup, fokus kembali); terang + gelap, 1280 dan 1712, dan satu lebar kecil (1024). Screenshot di `docs/status/uji-14b/p8-1/`, berdampingan dengan mockup.

**Selesai bila:** uji Electron lulus, tes hijau, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- pane lama tidak bisa dimuat di modal tanpa mengubah isinya;
- lebih dari 8 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (beberapa sesi berjalan paralel; batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya di Status PR. Nilai tanpa token memakai token terdekat.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5 batch 5C (Settings P8), berjalan paralel dengan P7 sesuai keputusan pemilik 2026-11-10. 8.1 adalah sub-phase pertama; 8.2a (nav) dan pane lain menyusul. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 376 merge (e67a1aad). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
