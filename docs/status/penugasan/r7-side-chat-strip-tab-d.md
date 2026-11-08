# R7: side chat strip tab dan bayangan float

- Nama sesi: `r7-side-chat-strip-tab-d`
- Id sesi: `local_bc0d3e1c-a523-4d65-8bf0-3a0ec8f43433`
- Dimulai: (tidak tercatat)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/vibrant-tu-c76fcb`
- PR: [#254](https://github.com/rafiraharja19/Works-AI-Agent/pull/254) (MERGED)
- Aktivitas terakhir: 2026-11-04T22:48:20.790Z
- Diarsipkan: tidak

## Brief

Kerjakan irisan **R7**. Cabang `fase-14b-r7-side-chat`, dari `origin/main` terbaru.

Butir:
1. **N14b-68:** strip tab side chat (`chat-side-chat.tsx:88`, `role="tablist"`, `overflow-x-auto`).
   - Sembunyikan bilah gulir yang terlihat.
   - Tab tetap bisa digeser dengan roda mouse: roda vertikal diterjemahkan ke gulir horizontal.
   - Tab juga bisa digeser dengan klik-tahan-geser (drag-to-scroll), tanpa memicu klik tab saat menyeret.
   - Tepi kiri dan kanan diberi efek pudar (mask gradient) hanya bila ada konten tersembunyi di sisi itu.
   - Hormati reduced motion.
2. **N14b-70:** mode float (`side-chat-layout.tsx:183`) memakai bayangan yang lebih tegas, `--shadow-window` (`styles.css:162`) atau token setara. **Latar main chat tidak diredupkan.**

Batas:
- Hanya `chat-side-chat.tsx` (bagian strip tab), `side-chat-layout.tsx` (bagian float), dan CSS kecil di blok milik side chat.
- Jangan menyentuh `SideComposer` atau composer; itu milik R6.

Gerbang (kriteria selesai):
- Vitest: strip tab tanpa scrollbar terlihat (kelas atau gaya), wheel menggeser `scrollLeft`, dan drag tidak memicu klik; float memakai token bayangan.
- Skenario Electron di `apps/desktop/test/side-chat-interaksi.mjs`, diperluas: terang dan gelap, lebar 1280 dan 1600, dengan 4 tab atau lebih. Pakai `WORKS_DATA_DIR` sementara, port acak, dan `Emulation.setFocusEmulationEnabled`.
- `cd apps/ui && npm run typecheck && npm run lint && npm test`.

Penutup:
- Laporan `docs/status/komparasi/R7.md` (format §3.5 `rencana-14b.md`), dengan screenshot sebelum dan sesudah di `docs/status/uji-14b/R7/`.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit` (path eksplisit), lalu push.
- Buka PR ke main (`--body-file`), tunggu CI, laporkan, lalu berhenti. Jangan merge.
- Jangan sentuh DB nyata, `D:\VSCode\TaskuBuddyWebDevelopment`, atau Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Revisi audit 14b berjalan sesuai rencana yang disetujui pemilik: `docs/design/rencana-revisi-audit-14b.md` di main. Baca irisan R7, "Aturan setiap brief", dan "Verifikasi". Temuan sumbernya ada di laporan `docs/status/komparasi/14b-10c.md` (N14b-68, N14b-70), dan keputusan pemilik tercatat di kolom "Koreksi pemilik". Aturan repo ada di `CLAUDE.md` dan `docs/PLAN.md`. Jawab dalam Bahasa Indonesia.
