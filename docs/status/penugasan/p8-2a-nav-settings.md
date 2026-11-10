# 14b 8.2a Nav Settings (5C)

- Nama sesi: `p8-2a-nav-settings`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p8-2a-nav-settings`
- Batch: 5C
- PR: [#380](https://github.com/rafiraharja19/Works-AI-Agent/pull/380)

## Brief

Kerjakan sub-phase **8.2a Nav Settings** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §8.2 (bagian 8.2a) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/settings.md`. Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/routes/settings.tsx` (nav modal dari 8.1, PR 376), `i18n.tsx`, `settings-panes.test.tsx`, dan langkah tambahan di `apps/desktop/test/p8-1-settings-modal-interaksi.mjs`.
- Isi pane tidak diubah. Pane yang belum ada di Works (mis. Usage & budget, Automations) **tidak dibuat** di sini; daftar di Status PR (dikerjakan 8.2c/8.2e).

**Logika:** urutan dan grup nav persis mockup:
- General: Appearance (`ti-palette`), Personal (`ti-user`)
- Models: Models & keys (`ti-cpu`), Usage & budget (`ti-chart-bar`)
- Safety: Approvals & safety (`ti-shield-check`), Access (`ti-folder-cog`)
- Work: Automations (`ti-bolt`, badge New), Subagents (`ti-users`), Coding agents (`ti-robot`), Connectors (`ti-plug-connected`)
- Devices: Browser & vault (`ti-browser`), Remote (`ti-device-mobile`), Data & backups (`ti-database`), Diagnostics (`ti-stethoscope`), Developer (`ti-code`, tersembunyi sampai Developer mode nyala)
- Ikon memakai padanan lucide yang dipakai Works.
- Pane lama yang namanya berbeda dipetakan ke item mockup terdekat; pane lama yang tidak punya tempat di daftar mockup → berhenti dan lapor (jangan dihapus).
- Deep link `?section=` membuka item yang benar; nama section lama tetap bekerja (alias).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka; tes navigasi dan deep link (termasuk alias lama).
- Electron: nav terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p8-2a/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau dan screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- pane lama tidak punya tempat di nav mockup;
- lebih dari 5 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (beberapa sesi berjalan paralel; batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang bila UI, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya di Status PR. Nilai tanpa token memakai token terdekat. Berat huruf 500 diizinkan (keputusan pemilik G5-5).
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5C (Settings P8): 8.1 modal sudah merge (PR 376). Sesi ini 8.2a; pane 8.2b–8.2f menyusul. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — keputusan pemilik (titik berhenti)
- Plugins & skills menjadi isi item "Connectors" (grup Work); `section=plugins` tetap alias.
- Desktop menjadi item tambahan di grup Devices (setelah Data & backups, sebelum Diagnostics), hanya di aplikasi desktop.
- Developer tetap tampil; penyembunyian sampai Developer mode nyala dikerjakan 8.2f.

### 2026-11-10 — merge
PR 380 merge (af298cfa). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
