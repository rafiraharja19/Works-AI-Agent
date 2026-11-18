# Fase 22U: perbaikan UI dari audit UI 2026-11-17
- Status: berjalan
- Diperbarui: 2026-11-18 (sesi U-0, Sonnet 5.5)
- Branch / worktree: fase-22-u0-lapis-dasar di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-0-lapis-dasar-2cf725
- Langkah terakhir selesai: kode U-0 (Button, formatWhen, hairline, input 32 px, describeError, kontras segmen, area klik, uppercase, Spinner, "…"); typecheck, lint, vitest per folder hijau
- Langkah berikutnya: `test:ui-sweep --tier quick`, uji Electron terang/gelap 720/1280/1920 (Chat, Settings, Tasks, Inbox, Knowledge), tangkapan layar ke docs/status/komparasi/bukti/22u-0/, PR ke main, tunggu ci-ok
- Menunggu: tinjauan pemilik (PR UI; keputusan primary per tampilan)
- Rencana disetujui: docs/design/rencana-fase-22.md (bagian 22U, baris U-0)
- Bahan: docs/design/apple-design.md §11 baris 2026-11-18
- Aturan khusus alur: satu irisan = satu PR; GU2 (10 irisan halaman) menunggu U-0 di-merge

## Catatan
- Primary yang dipertahankan (satu per berkas tampilan): Add memory, Install a skill, New scheduled task, aksi kepala pane Settings, tombol dialog, kartu pertanyaan. Diturunkan: Approve (Skills/Tools/Catalog), Run now, Save/Search Memory, submit form Reminders/Workflows/Catalog/Jobs.
- 26 elemen tetap `border border-border` karena punya `hover:border-*`/`focus:border-*`.
- Sisa dari plan yang belum: tidak ada tombol `size` baru; `size` md/sm/page/icon sudah ada, kelas tempelan (min-h-9/10, h-5 px-1) diganti ukuran yang ada.
