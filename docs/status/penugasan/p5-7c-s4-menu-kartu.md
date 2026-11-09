# 14b 5.7c S4 Menu ⋯ Run in background + kartu (PR 344)

- Nama sesi: `p5-7-menu-lainnya` (dilanjutkan; sesi yang memegang PR 344)
- Id sesi: local_dff1aff5-3f24-4a58-b0bd-311b19f76d86
- Cara mulai: pesan lanjutan main chat
- Model / effort: claude-sonnet-5-5 / medium
- Branch: branch PR 344
- Batch: 4B lajur S (irisan S4 dari 5.7b; S1–S3 sudah merge: PR 348, 347, 351)
- PR: 344

## Brief

Selesaikan PR 344 dengan irisan **S4** dari `docs/design/rencana-5-7b-bg-giliran.md` (sudah di `main`).

Langkah awal: merge biasa `origin/main` ke branch PR 344 (tanpa rebase/force push). Branch harus memuat mockup varian B (PR 345), S1 (PR 348), S2 (PR 347), dan S3 (PR 351, `moveTurnToBackground()` di `lib/chat-store.ts`).

**Isi:**
- Item "Run in background" mengikuti mockup seksi `side-chat`, keadaan `bg-b1-menu`, `bg-b2-sesudah`, dan `bg-b3-tanpa-giliran` (PNG `docs/status/uji-14b/p5-7a/`).
  - Item **tidak** membuka dialog "Task" (`PromptDialog` varian A dihapus dari alur ini).
  - Item aktif hanya bila giliran berjalan (`pending` dan `taskId` ada). Klik memanggil `moveTurnToBackground()`.
  - Bila tidak ada giliran berjalan, item nonaktif dengan tooltip sesuai mockup `bg-b3`.
  - Toast "Moved to background" sesuai `bg-b2`.
- Kartu Background tasks di rail (`components/inspector/background-tasks-card.tsx` atau berkas kartu yang ada) memberi label "Moved turn" bila `source_conversation_id === conversation_id`.
- Sambung otomatis saat percakapan dibuka ulang tidak diubah.

**Berkas:** `apps/ui/src/components/conversation-menu.tsx` (+ tes), `apps/ui/src/routes/chat.tsx` (hanya prop menu), dan kartu Background tasks (+ tes). Jangan ubah `chat-store.ts` kecuali ada bug S3 (lapor dulu).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Electron nyata (`WORKS_DATA_DIR` sementara + seed; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, untuk semua keadaan:
  - menu dengan giliran berjalan;
  - sesudah dipindah (toast + kartu);
  - tanpa giliran (item nonaktif + tooltip);
  - buka ulang percakapan saat masih berjalan (menyambung);
  - kirim pesan saat berjalan di latar (ditolak, teks tetap).
- Giliran berjalan memakai stub/model palsu yang lambat; jangan memakai API nyata.
- **Aturan Electron:** maksimal 1 uji Electron bersamaan di mesin ini. Sebelum mulai, cek `tasklist | grep -i electron`. Bila ada Electron uji dari worktree lain, tunggu sampai selesai. Sesi 5.4 juga butuh Electron.
- Screenshot di `docs/status/uji-14b/p5-7/`. Sandingkan dengan PNG mockup `p5-7a`.

**Titik berhenti:** keputusan visual yang tidak diatur mockup; bug di S1–S3; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh DB nyata.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit dan push ke branch PR 344.
- Perbarui bagian **Status** PR 344 (uji + angka, bukti, beda tersisa).
- Jangan merge. Jangan memantau CI dengan loop.
- Lapor: ringkasan, angka uji, beda tersisa.

## Catatan main chat

### 2026-11-09 — keputusan pemilik (PR 344)
- Composer setelah dipindah ke latar: perbaiki di 344 (keterangan giliran berjalan di latar, composer terkunci).
- Posisi toast: pemilik meminta mockup dua versi (5.7d, `p5-7d-mockup-toast.md`). Posisi ditahan.
- Sesi menjalankan Electron bersamaan dengan 5.4 (melanggar batas 1); sudah diingatkan.

### 2026-11-09 — toast
Pemilik memilih toast kanan bawah (5.7d A). PR 344 tidak perlu diubah. Perbaikan composer ada di commit 1864e88f.

### 2026-11-09 — merge
PR 344 merge (ad1f68bc) setelah T5 dan update-branch; CI hijau.
