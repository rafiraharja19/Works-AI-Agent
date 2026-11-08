# G2: menu Electron dari registri

- Nama sesi: `g2-menu-registri`
- Id sesi: `local_9615475f-1d6c-4bf2-ac6f-63fdb9f3a250`
- Dimulai: 2026-11-05T18:13:39.571Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/affectionate-germain-6c403c`
- PR: [#276](https://github.com/rafiraharja19/Works-AI-Agent/pull/276) (MERGED)
- Aktivitas terakhir: 2026-11-05T18:24:41.114Z
- Diarsipkan: tidak

## Brief

Cabang dari `origin/main`. `apps/desktop/src/app-menu.mjs` kini menulis akselerator sebagai teks tetap dan hanya memuat Cycle Sidebar, New Chat, Settings, Close Window. Bangun menu dari registri `apps/ui/src/lib/desktop-commands.ts` (satu sumber), termasuk Search (Ctrl+K) dan Go to Chat/Inbox/Knowledge/Tasks (Ctrl+1…4). Pertahankan `registerAccelerator: false` bila renderer yang menangani. Cari cara berbagi registri antara `apps/ui` dan `apps/desktop` yang sudah dipakai repo (mis. berkas JSON/`.mjs` bersama atau langkah build); jangan menambah dependensi. Bila butuh perubahan arsitektur build atau IPC baru, berhenti dan tanya.

Tes: setiap perintah registri bertanda menu muncul di menu dengan akselerator yang sama; menambah perintah bertanda menu di registri tanpa menu membuat tes merah (buktikan dengan mutasi tangan, catat di laporan). Uji Electron nyata: menu terbuka, shortcut jalan (harness CDP `apps/desktop/test/`, `WORKS_DATA_DIR` sementara, port acak 19000–19899, `Emulation.setFocusEmulationEnabled`). Laporan `docs/status/komparasi/G2.md` (format §3.5 `rencana-14b.md`).

Commit, push, buka PR ke `main`, berhenti. Jangan merge. Selesai bila PR terbuka, CI hijau, tes kesetaraan + bukti mutasi ada.

## Latar (background)

Proyek Works (Electron + React + FastAPI), Fase 14b. Gerbang §3.6 menunggu temuan audit 14b.2 N14b-26 yang sudah diputuskan pemilik: menu aplikasi Electron dibangun dari registri shortcut. Rincian: `docs/design/rencana-14b.md` (cari N14b-26, sekitar baris 403) dan `docs/status/komparasi/14b-2.md`. Rencana induk: `docs/design/rencana-gerbang-3-6.md` di `origin/claude/fase-14b-works-lanjutan-15334e` (`c39ee73`). Sesi paralel lain: G0 (dokumen), G1 (sidebar, `components/icons/`), G3 (`components/activity/*`) — jangan sentuh berkas itu. Aturan: `CLAUDE.md` (commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, jangan push ke main, jangan force push, jangan sentuh DB nyata).
