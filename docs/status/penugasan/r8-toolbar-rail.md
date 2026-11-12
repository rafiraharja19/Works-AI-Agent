# R8: toolbar chat, kartu Output, boundary rail

- Nama sesi: `r8-toolbar-rail`
- Id sesi: `local_3dffdffe-e2f0-4633-b385-7bd82a49aab5`
- Dimulai: 2026-11-05T04:59:41.347Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-r8-toolbar-rail-eeb561`
- PR: [#263](https://github.com/rafiraharja19/Works-AI-Agent/pull/263) (MERGED)
- Aktivitas terakhir: 2026-11-05T05:06:59.588Z
- Diarsipkan: tidak

## Brief

Kerjakan irisan **R8**. Cabang `fase-14b-r8-toolbar-rail`, dari `origin/main` terbaru.

1. **N14b-67:** ekstrak tombol header ke `components/chat-toolbar-actions.tsx`, berurutan Session Rail · Side chat · ⋯.
   - Tombol Side chat membuka panel side chat lewat aksi yang sama dengan `Ctrl+;`, dengan tooltip dan `aria-pressed`.
   - Pakai komponen tombol ikon yang sudah ada, dengan ukuran sama seperti `SessionRailToggle`.
   - Jangan menambah Globe, Terminal, atau Folder; jangan juga menyisakan placeholder kosong.
2. **N14b-27:** `SessionRail` membungkus tiap kartu dengan `FeatureBoundary` (label `rail-card`, `resetKey={conversationId}`), sesuai rencana §1. Salin tes bukti menjadi `components/inspector/session-rail-boundary.test.tsx`.
3. **N14b-60, kartu Output:**
   - Cari sumber data berkas buatan agen per percakapan yang sudah ada: data `FilesCard` bagian generated, artefak, atau checkpoint.
   - Bila sumber yang ada cukup, buat kartu Output memakai `ChatFileResult`, lalu ubah `FilesCard` agar tidak menampilkan daftar yang sama dua kali. Bila perlu, gabungkan bagian generated ke kartu Output.
   - **Bila butuh endpoint baru atau migrasi, berhenti sebelum menulis kode** dan laporkan usulan bentuk endpoint-nya ke main chat.

Batas:
- `routes/chat.tsx` (bagian toolbar dan rail saja), `components/chat-toolbar-actions.tsx` (baru), `components/inspector/*`, `chat-file-result.tsx`, kunci i18n, dan tes.
- Jangan sentuh composer, dock, atau activity.

Gerbang (kriteria selesai):
- Tes urutan toolbar (tiga tombol, urutan tetap).
- `session-rail-boundary.test.tsx`.
- Tes kartu Output: tampil dengan data, tersembunyi tanpa data, tanpa duplikat dengan `FilesCard`.
- Skenario Electron singkat: toolbar dan rail terang dan gelap, lebar 1280, `WORKS_DATA_DIR` sementara, port acak, emulasi fokus.
- `cd apps/ui && npm run typecheck && npm run lint && npm test`.

Penutup:
- Laporan `docs/status/komparasi/R8.md` (format §3.5), dengan screenshot.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit` (path eksplisit), lalu push.
- Buka PR ke main (`--body-file`), tunggu CI, laporkan, lalu berhenti. Jangan merge.
- Jangan sentuh DB nyata, `D:\VSCode\TaskuBuddyWebDevelopment`, atau Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Revisi audit 14b mengikuti rencana yang disetujui pemilik: `docs/design/rencana-revisi-audit-14b.md` di main. Baca irisan R8, "Aturan setiap brief", dan "Verifikasi".

Keputusan pemilik:
- **N14b-67:** header chat kanan berurutan Session Rail · Side chat · ⋯ (kiri ke kanan). Globe, Terminal, dan Folder **tidak** dikerjakan; nanti datang lewat sub-fase 14b.20 Folder kerja. Rencana lama N14b-29 (Globe/Folder/Export) diganti oleh keputusan ini.
- **N14b-60:** kartu Output di session rail, berisi berkas buatan agen, seperti mockup dan Claude.ai. `ChatFileResult` (`components/chat-file-result.tsx`, kini hanya dipakai tes) dipakai di sana, bukan di kolom chat.
- **N14b-27:** `FeatureBoundary` per kartu rail. Rencana dan bukti ada di `docs/design/rencana-14b-5-tindak-lanjut.md` §1 dan `docs/status/komparasi/bukti/14b-5-n14b-27.test.tsx.txt`.

Laporan sumber: `docs/status/komparasi/14b-10b.md`, `14b-10c.md`, `14b-5.md`.

Peta saat ini:
- Toolbar ada di `routes/chat.tsx` sekitar baris 707-729: `AppToolbar` dengan `SessionRailToggle` dan `ConversationMenu`. Side chat belum punya tombol; hanya lewat ⋯, `Ctrl+;`, atau composer.
- Rail: `components/inspector/session-rail.tsx`, kartu dirender di `chat.tsx` sekitar 754-770.
- `FilesCard` (`components/inspector/files-card.tsx`) bagian "generated" berisi artefak.
- Berkas AI ada di `ai-generated/`, disajikan `routers/files.py`. Belum ada endpoint daftar output per percakapan.

Aturan repo ada di `CLAUDE.md` dan `docs/PLAN.md`. Jawab dalam Bahasa Indonesia.
