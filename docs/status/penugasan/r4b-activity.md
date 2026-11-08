# R4b: activity stream accordion per aksi

- Nama sesi: `r4b-activity`
- Id sesi: `local_fa25f00b-c909-49da-b08c-76859ecdb4fc`
- Dimulai: 2026-11-04T22:21:01.451Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / high
- Konteks: fresh
- Branch: `claude/fase-14b-r4b-activity-df400d`
- PR: [#255](https://github.com/rafiraharja19/Works-AI-Agent/pull/255) (MERGED)
- Aktivitas terakhir: 2026-11-04T23:08:16.522Z
- Diarsipkan: tidak

## Brief

Kerjakan irisan **R4b**. Cabang `fase-14b-r4b-activity`, dari `origin/main` terbaru.

Keadaan sekarang:
- `chat-message-item.tsx:123-180` merender satu `ActivityGroup` di atas jawaban.
- `components/activity/activity-group.tsx` berisi header grup dan baris `ActivityRow` yang bisa dibuka menjadi `ActivityCard`.
- `activity-cards.tsx`: teks `text-caption`/`text-footnote`.
- Store: `chat-store.ts:1450-1497` (tool_activity terpisah dari token/segment); `lib/activity/model.ts`.

Kerjakan, mengikuti `docs/design/mockup-14b.html` `#activity-stream` (baris 791–938) dan Claude.ai:
1. **N14b-80, narasi memutus grup:**
   - Live: posisi teks direkam saat frame `tool_activity` tiba (pakai `text_offset` dari backend bila ada).
   - Riwayat: pakai `text_offset` dari backend. Item tanpa posisi (riwayat lama) jatuh ke satu grup di atas teks.
   - Jawaban dirender berselang-seling: narasi → grup → narasi → grup.
2. **N14b-80, accordion per aksi:**
   - Tiap aksi adalah item accordion sendiri: baris dengan chevron dan ikon jenis, ringkasan, dan durasi bila ≥ 1 detik. Diklik, item membuka kartu rincian.
   - Header grup tetap berupa kalimat ringkas yang bisa dilipat, seperti mockup ("Ran 3 commands · 1 failed · 9.4s").
   - Perilaku buka/tutup (running terbuka, OK menutup sekitar 600 ms, galat tetap terbuka) dan Collapse all PR 233 dipertahankan.
3. **N14b-80, ukuran teks:**
   - Baris dan header aktivitas memakai `--chat-body-size` (sama dengan jawaban), font sans, warna abu (`muted-foreground`).
   - Isi kartu (output mono) proporsional, misalnya satu langkah di bawahnya, tetap dari token.
   - Jangan memakai angka px mentah.
4. **N14b-83:**
   - Baris galat bisa diklik dan membuka kartu foldable berisi rincian galat (pesan, kode, exit code, output).
   - Kalimat ramah dari `describeError` **bukan** bagian irisan ini (milik 14b.12); pakai teks yang ada sekarang.
5. **N14b-69:** hapus komentar usang `/btw` di `chat-message-item.tsx:55` dan `chat-actions.tsx:33`.
6. Tipe klien membaca field baru R4a (`text_offset`; durasi tidak ditampilkan ulang di sini).

Batas:
- **Jangan** mengerjakan reasoning, "Thinking…", atau kursor (R4c).
- **Jangan** mengerjakan baris Reconnecting, `TurnSummary`, `task_status`, atau daftar percakapan (R4d).
- **Jangan** mengubah ikon subagen (88 milik 14b.15).
- Jangan menyentuh `routes/chat.tsx`, `chat-dock.tsx`, atau composer.

Gerbang (kriteria selesai):
- `components/activity/activity-gate.test.tsx` (pola `controls-gate.test.tsx`):
  - narasi memutus grup;
  - satu item ber-`aria-expanded` per aksi;
  - ukuran teks baris memakai token `--chat-body-size`, tanpa `text-caption`/`text-footnote` di baris;
  - baris galat bisa dibuka;
  - riwayat tanpa posisi tetap satu grup.
- Perluas `apps/desktop/test/activity-interaksi.mjs`: narasi di antara dua grup, buka/tutup per aksi, dan galat foldable. Terang dan gelap, lebar 1280, `WORKS_DATA_DIR` sementara, port acak, emulasi fokus. Semua langkah lama tetap lulus.
- `cd apps/ui && npm run typecheck && npm run lint && npm test`.

Penutup:
- Laporan `docs/status/komparasi/R4b.md` (format §3.5), dengan screenshot berdampingan Works vs mockup di `docs/status/uji-14b/R4b/`.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit` (path eksplisit), lalu push.
- Buka PR ke main (`--body-file`), tunggu CI, laporkan, lalu berhenti. Jangan merge.
- Bila irisan terlalu besar, berhenti dan minta main chat memecahnya.
- Jangan sentuh DB nyata, `D:\VSCode\TaskuBuddyWebDevelopment`, atau Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Revisi audit 14b berjalan sesuai rencana yang disetujui pemilik: `docs/design/rencana-revisi-audit-14b.md` di main. Baca irisan R4b, R4c, R4d (untuk batas), "Aturan setiap brief", dan "Verifikasi". R4a sudah merge (PR 252). Backend kini mengirim `text_offset` per item `tool_activity`, durasi dan posisi reasoning, serta `duration_ms` giliran, baik live maupun di riwayat; rinciannya di `docs/status/komparasi/R4a.md`. PR 233 (Collapse all lewat `lib/activity-collapse.ts`) juga sudah di main. Keputusan pemilik ada di laporan `docs/status/komparasi/14b-9-pr1.md` (N14b-80, 83) dan `apple-design.md` K12/§2.5 yang sudah diperbarui. Aturan repo ada di `CLAUDE.md` dan `docs/PLAN.md`. Jawab dalam Bahasa Indonesia.
