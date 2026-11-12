# p8-4-keputusan-inbox

- **Judul:** 14b 8.4 Keputusan langsung di Inbox
- **Branch:** `fase-14b-p8-4-keputusan-inbox`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 5D

## Brief

Kerjakan sub-phase **8.4 Keputusan langsung di Inbox**.

Baca:
- `CLAUDE.md`, `docs/design/apple-design.md`;
- `docs/design/rencana-perbaikan-pasca-audit-14b.md`: bagian sub-phase ini (P8), "Aturan kerja tiap sub-phase", "Peta warna mockup → Works", K14;
- `docs/design/rencana-gelombang-5-pasca-audit.md`: batch 5D;
- lembar spesifikasi `docs/design/mockup-14b-spec/inbox.md` (mockup menang); mockup `docs/design/mockup-14b.html` seksi `inbox`.

Keadaan sekarang: P9 selesai (PR 417–434). Pane Settings › Notifications ada (9.14); kategori `needs_approval` dipakai izin chat dan izin task (satu kunci). Komponen: `components/inbox-page.tsx`, `routes/inbox.tsx`.

Aturan:
- `WORKS_DATA_DIR` sementara + seed; DB nyata tidak disentuh.
- Gerbang 1.2: Electron nyata, jendela 1280 dan 1712 asli, terang + gelap, berdampingan dengan PNG mockup (`apps/desktop/scripts/gerbang-mockup.mjs`), di `docs/status/uji-14b/<id>/`.
- Aturan giliran: jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir (PR siap) atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti (berhenti dan lapor):** keputusan visual yang tidak diatur mockup; butuh migrasi atau endpoint backend baru; lebih dari 10 berkas di luar tes. Buka PR, lapor ke main chat. Jangan merge.

**Berkas:** `components/inbox-page.tsx` (+ komponen item bila perlu), API persetujuan dan instalasi yang sudah ada (`lib/api.ts`), tes.

**Logika:**
- Item izin: Allow once / Add to job permissions / Deny.
- Item skill: Review and install.
- Item lain: Approve.
- Memanggil API yang sama dengan kartu izin di chat (jangan buat endpoint baru). Item selesai menjadi redup (`.gone` opacity .45) dengan label "Done".
- Bila keputusan sudah diambil di chat, item Inbox ikut menjadi Done (dan sebaliknya).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Electron: keputusan dari Inbox tercermin di chat asalnya (izin chat dan izin task), dan sebaliknya; Deny; Add to job permissions; terang + gelap.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 5D (Inbox, P8). Rencana: `docs/design/rencana-perbaikan-pasca-audit-14b.md` dan `docs/design/rencana-gelombang-5-pasca-audit.md`. Main chat (Opus) memeriksa PR, memantau CI, dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

**2026-11-12, keputusan pemilik (hambatan sesi).** (a) Payload `GET /api/inbox` diperluas untuk item izin: `pending_id`, id opsi, tool, target, `job_id` (tanpa endpoint baru). (b) "Add to job permissions" hanya untuk item ber-`job_id`: tool berkas = folder target ke read/write folders amplop job; shell = pola `^<perintah ter-escape>$`; lewat PUT envelope + approve; tinjauan keamanan di PR. (c) Inbox mengembalikan item selesai 24 jam terakhir; tampil redup "Done". Migrasi skema = berhenti dan lapor. Bila > 10 berkas: pecah 8.4a (payload, keputusan, Done) dan 8.4b (izin job).
