# 14b 4C-sisa: sorot GitHub di Catalog, popover Git <1280, uji Electron subagen

- Nama sesi: `p6-sisa-4c`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-sisa-4c`
- Batch: 4C (sisa)
- PR: (belum)

## Brief

Selesaikan **sisa batch 4C** (permintaan pemilik 2026-11-10). Ada tiga butir:

1. **Connect GitHub menyorot item GitHub.** Kartu Environment (6.2, PR 367) membuka Catalog tanpa menandai item GitHub. Item GitHub harus tergulir ke tampilan dan tersorot.
2. **Popover Git di lebar <1280.** Popover Git (6.2) belum diuji di bawah 1280. Uji di 1024 dan 1100: popover tidak terpotong, tidak keluar jendela, dan keyboard tetap jalan.
3. **Uji Electron subagen.** Klik baris "Started N subagents" di chat (6.6, PR 365) harus membuka atau menyorot kartu Subagen di rail. Saat ini baru diuji di tes unit; tambahkan langkahnya ke `apps/desktop/test/p6-6-subagen-interaksi.mjs`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- `docs/status/penugasan/p6-2-baris-git.md` dan `p6-6-subagen.md` (catatan merge dan sisa);
- `docs/design/apple-design.md`.

**Berkas (perkiraan):**
- `apps/ui/src/components/knowledge/catalog-tab.tsx` (tidak punya mekanisme sorot), dan pemanggil Connect GitHub di `environment-card.tsx`;
- komponen popover Git dari PR 367 (bila perlu perbaikan posisi);
- tes unit terkait;
- `apps/desktop/test/p6-2-git-interaksi.mjs` dan `p6-6-subagen-interaksi.mjs`.

**Acuan mockup:** `docs/design/mockup-14b.html`. Cari dengan `node scripts/mockup-spec.mjs`.
- Bila mockup sudah punya gaya sorot item katalog, salin.
- Bila mockup diam soal sorot, pakai pola sorot yang sudah ada di Works (mis. sorot kartu rail 6.6) dan tulis di Status PR sebagai keputusan yang perlu dikonfirmasi pemilik. Bila pola yang ada pun tidak ada, **berhenti dan tanya main chat** (keputusan visual).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Electron:
  - butir 1 dan 2 di `p6-2-git-interaksi.mjs` (tambah lebar 1024);
  - butir 3 di `p6-6-subagen-interaksi.mjs`;
  - terang + gelap. Screenshot di `docs/status/uji-14b/p6-sisa/`.
- `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`). Repo demo di folder sementara. Maksimal 2 Electron bersamaan dari sesi ini (sesi T7 berjalan paralel).

**Selesai bila:** ketiga butir lulus di Electron dan tes hijau.

**Titik berhenti:**
- keputusan visual yang tidak diatur mockup maupun pola yang sudah ada;
- butuh perubahan backend;
- lebih dari 8 berkas.

**Aturan:**
- DB nyata tidak disentuh. Jangan menjalankan git checkout di repo Works dari uji.
- Jangan mengubah `activity-interaksi.mjs`, `cdp.mjs`, atau `p6-4-files-interaksi.mjs` (wilayah sesi T7).
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti path screenshot, beda tersisa, keputusan visual yang perlu konfirmasi), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Batch 4C (isi kartu rail P6) sudah merge (PR 358–368) dengan beberapa sisa. Pemilik meminta sisa itu diperbaiki sebelum gelombang 5. Mockup adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 370 merge (e24e81bf). CI hijau (backend sempat gagal karena tes timing `test_stream_offload` /health 0,236 dtk > 0,2; tidak terkait, jalan ulang lulus). Electron git 76/76, subagen 52/52 (laporan sesi). Pemilik memilih sorot GitHub "garis aksen + jarak dalam" (8px, 1,2 dtk; mockup diam, pola sorot 6.6).
