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
