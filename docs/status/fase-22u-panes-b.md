# Fase 22U U-panes-b: Subagents dan Browser & vault
- Status: menunggu pemilik
- Diperbarui: 2026-11-19 (sesi u-panes-b, Sonnet)
- Branch / worktree: claude/fase-22u-panes-b-b84469 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-panes-b-b84469
- Langkah terakhir selesai: kode `subagents-section.tsx` dan `browser-section.tsx` + vitest (subagents 19, browser, settings-index, primary-buttons lulus); tsc dan eslint bersih; Electron `apps/desktop/test/u22-panes-b-interaksi.mjs` 74/74 (terang+gelap, 720/1280/1920, sebelum+sesudah muat ulang, tautan menuju skills-tools); bukti di `docs/status/komparasi/bukti/22u-panes-b/`
- Langkah berikutnya: PR, tunggu ci-ok; keputusan pemilik soal peringatan Researcher
- Menunggu: ci-ok, izin merge, keputusan pemilik (peringatan Researcher)
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris U-panes-b)
- Aturan khusus alur: hanya `subagents-section.tsx`, `browser-section.tsx`, tesnya; jangan ubah perilaku peringatan Researcher

## Catatan
- Subagents: lima batas angka (Per task, Items per call, dua batas token, Skill budget) di balik tombol "Advanced limits" (tertutup bawaan; nilainya tetap ikut disimpan). Karakter ⚠ diganti `TriangleAlert`. Id profil tidak tampil di baris, usulan, dan pratinjau impor; nilai awal Duplicate diturunkan dari nama ("researcher-copy"). Baris profil: Edit + menu ⋯ (Duplicate…, Delete). Label sakelar ditulis satu baris.
- Browser: tautan "Knowledge › Skills & tools" (tujuan `/skills-tools?tab=installed`, rute ada); "incognito chats".
- **Temuan "risky tool mix" (untuk pemilik):** profil bawaan Researcher (`services/agent/store/subagents.py:73`) berisi `web_search` + `read_file`, `list_dir`, `memory_search`. `tool_warnings()` (`services/agent/subagents.py:122`) mengeluarkan kode `read_and_outbound` bila ada tool baca-lokal (`READ_LOCAL_TOOLS`) bersama tool keluar (`OUTBOUND_TOOLS = {web_search}`): halaman web berinstruksi jahat bisa membuat subagen membaca berkas lalu membocorkan isinya lewat kata kunci pencarian. Jadi peringatan itu benar menurut aturannya, bukan bug. Pilihan: (A, rekomendasi) biarkan peringatan, ini risiko nyata; (B) pecah Researcher jadi dua profil (web saja; lokal saja); (C) buang `read_file`/`list_dir` dari Researcher bawaan, sisakan `memory_search`... namun `memory_search` juga termasuk baca-lokal, jadi peringatan tetap. Tidak ada perilaku yang diubah.

## Keputusan pemilik 2026-11-19: pecah Researcher (irisan backend susulan)
Pemilik memilih B untuk peringatan "risky tool mix", dan memutuskan pemecahan serta migrasinya menjadi **irisan backend terpisah**. PR 690 tidak berubah; tidak ada kode migrasi di sini.

**Rancangan (bahan irisan susulan)**
- Id `peneliti` tetap, menjadi **Web researcher**: `web_search`, `calculate`. Id tetap agar `default_profile`, riwayat `subagent_runs`, dan katalog tidak rusak.
- Profil baru `peneliti-lokal` = **Local researcher**: `read_file`, `list_dir`, `memory_search`, tanpa tool keluar. Nama tampil adalah usulan sesi U-panes-b.
- Migrasi: hanya untuk baris `peneliti` yang belum disunting pengguna (cocok dengan nilai bawaan lama): buang tool baca-lokal dan buat `peneliti-lokal`. Profil yang sudah disunting tidak disentuh. Penyebabnya: `ensure_defaults()` (`services/agent/store/subagents.py:296`) hanya membuat profil bawaan sekali (`defaults_seeded`), jadi mengubah `BUILTIN_PROFILES` saja tidak mengubah DB yang ada; `reset_defaults()` menimpa baris `peneliti` hanya bila pengguna menekannya.

**Rujukan id `peneliti` yang ikut diperiksa**
- Kode: `services/agent/store/subagents.py:22` (`default_profile`), `ROLE_IDENTITY` dan `BUILTIN_PROFILES` di berkas yang sama; `services/agent/catalog/curated.json:29,309` (`suggested_profiles`).
- Tes backend: `test_audit_export.py:41,42,74,109`, `test_b3_data.py:59,176`, `test_capabilities_overview.py:53`, `test_integration_5_7.py:120-124`.
- Data: `subagent_runs.profile_id` dan setelan `default_profile` tersimpan; `subagent_profiles` di DB pengguna.
- Dokumen: `docs/design/profil-subagen-final.json`, `profil-subagen-draf.json`, `docs/uji-kapabilitas.md:110`, `docs/design/audit-ekosistem-2.md`.
- UI: tes `subagents-section.test.tsx` memakai `peneliti` hanya sebagai id fixture.
