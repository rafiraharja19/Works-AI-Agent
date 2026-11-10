# 14b T9 Side chat tidak terbuka setelah muat ulang (R7)

- Nama sesi: `t9-side-chat-reload`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-t9-side-chat-reload`
- Batch: 5B (tes goyah, keputusan pemilik 2026-11-10)
- PR: (belum)

## Brief

Selidiki dan perbaiki kegagalan acak R7 di `apps/desktop/test/side-chat-interaksi.mjs`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat 7.11, PR 392). Baca `CLAUDE.md`, bagian Status [PR 392](https://github.com/rafiraharja19/Works-AI-Agent/pull/392), dan `docs/design/apple-design.md` bila menyentuh UI.

**Gejala (dari sesi 7.11):**
- `WORKS_ONLY_R7=1` gagal 4 dari 5 run di `origin/main` sebelum 7.11, dengan error `scrollLeft` null di `runStrip` ("tab=0").
- Setelah muat ulang, Ctrl+; tidak membuka panel: `[data-side-chat-wrapper]` null, padahal pesan sudah ada dan `/side-chats` mengembalikan tab.
- PR 392 menambah tunggu anchor main chat sebelum Ctrl+;. Setelah itu beberapa run penuh 140/140 hijau, sisanya masih gagal di R7.

**Tugas:**
- Tentukan apakah ini bug produk (pintasan Ctrl+; atau pemulihan tab side chat setelah reload tidak jalan saat state belum siap) atau tes yang terlalu cepat. Buktikan dengan data (log, keadaan store, urutan event).
- Bug produk: perbaiki di kode produk, di tempat paling sempit, plus tes unit yang gagal sebelum perbaikan.
- Tes terlalu cepat: tunggu kondisi yang tepat (bukan sleep, bukan retry).
- Jangan melonggarkan asersi, jangan menambah retry atau pengulangan.

**Uji:**
- `WORKS_ONLY_R7=1` 10 run berturut-turut hijau, lalu `side-chat-interaksi` penuh 3 run berturut-turut hijau.
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree karena Prism tidak terpasang; lulus di CI).

**Selesai bila:** akar masalah terbukti, perbaikan + tes, dan angka run di atas tercapai.

**Titik berhenti (berhenti dan lapor ke main chat):**
- perbaikan butuh perubahan perilaku yang terlihat pengguna (tanya pemilik);
- butuh migrasi;
- lebih dari 5 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (akar, bukti, uji + angka, berkas), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, akar, angka run, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5B hampir selesai; 7.11 (PR 392) di-merge dengan R7 masih goyah karena kegagalan itu sudah ada di main. Pemilik memutuskan T9 terpisah. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
