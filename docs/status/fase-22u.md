# Fase 22U: perbaikan UI dari audit UI 2026-11-17
- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-19 (main chat)
- Branch / worktree: — (GU2 selesai; irisan susulan belum dimulai)
- Langkah terakhir selesai: GU2 selesai, 10 PR merge: 687 U-sidebar, 688 U-inbox, 689 U-settings, 690 U-panes-b, 691 U-panes-a, 692 U-knowledge, 693 U-desktop-panes, 694 U-menu, 695 U-tasks (termasuk bug centang Notify), 696 U-chat. Baris §11 GU2 digabung di PR 697; tes code-highlight 90 dtk di PR 698. Rincian per irisan: docs/status/fase-22u-<irisan>.md
- Langkah berikutnya: irisan susulan GU2 (lihat Catatan), lalu G1 (Fase 22) dengan aba-aba pemilik
- Menunggu: aba-aba pemilik untuk irisan susulan / G1
- Rencana disetujui: docs/design/rencana-fase-22.md (bagian 22U, baris U-0)
- Bahan: docs/design/apple-design.md §11 baris 2026-11-18
- Aturan khusus alur: satu irisan = satu PR; GU2 (10 irisan halaman) menunggu U-0 di-merge

## Catatan
- Irisan susulan GU2 (keputusan pemilik 2026-11-19):
  - U-menu-b: D-02 (Help > Keyboard Shortcuts `Ctrl+/`, padanan menu Side chat dan Knowledge); butuh handler di `apps/ui` (desktop-commands.ts, __root.tsx, chat.tsx). Bahan: fase-22u-menu.md.
  - U-checkbox: akar bug centang Notify ada di `components/ui/checkbox.tsx` (input `sr-only` absolute tanpa induk `relative`, fokus menggulir akar aplikasi); perbaiki di komponen, cabut tambalan di Tasks, uji semua pemakai Checkbox. Bahan: fase-22u-tasks.md.
  - Researcher dipecah (backend + migrasi): id `peneliti` = Web researcher (web_search, calculate), baru `peneliti-lokal` = Local researcher (read_file, list_dir, memory_search); migrasi hanya profil yang belum disunting; uji migrasi pada salinan DB. Bahan dan daftar rujukan: fase-22u-panes-b.md.
  - Tes rapuh saat runner sibuk: `chat-side-chat` (strip 'Working…'), `code-theme-picker`, `chat-store-learned`, `chat-16-lanjut-interaksi` (timeout CDP). Diperkuat agar tidak bergantung kecepatan mesin.
- CI 2026-11-19: banyak kegagalan GU2 berasal dari 4 runner di satu laptop yang padat (6 CI PR + sesi Electron bersamaan). Runner 4 dimatikan atas permintaan pemilik; merge dijalankan berurutan.
- Primary yang dipertahankan (satu per berkas tampilan): Add memory, Install a skill, New scheduled task, aksi kepala pane Settings, tombol dialog, kartu pertanyaan. Diturunkan: Approve (Skills/Tools/Catalog), Run now, Save/Search Memory, submit form Reminders/Workflows/Catalog/Jobs.
- 26 elemen tetap `border border-border` karena punya `hover:border-*`/`focus:border-*`.
- Sisa dari plan yang belum: tidak ada tombol `size` baru; `size` md/sm/page/icon sudah ada, kelas tempelan (min-h-9/10, h-5 px-1) diganti ukuran yang ada.
- Kontras (`test:ui-sweep --tier kontras`, terang+gelap, 1280): 0 kegagalan baru; bukti `docs/status/komparasi/bukti/22u-0/kontras.txt|json`. Temuan lama (bukan dari U-0, berkas tidak diubah): badge Inbox "11" di sidebar (`app-sidebar.tsx:59`, `text-accent` di `bg-accent/12`) 4.36-4.37:1, di baris aktif Inbox 3.6-3.91:1; pil "New" di palet perintah Settings (`settings.tsx:228`) 4.36-4.37:1. Perlu >= 4.5. Diperbaiki memakai opsi A (rekomendasi): tint /8 dan `bg-surface` di baris aktif; ukur ulang 0 di bawah ambang (pemilik memilih A, 2026-11-19; baris Inbox aktif lolos).
- Area klik (dari kelas): Switch default 18+8=26 px, sm 16+8=24; segmen pane min-h-7, default min-h-6; chip sitasi 16+8=24; tombol baris Inbox 30 px.
- Full sweep (720/1280/1920, terang+gelap, build ulang): 0 kegagalan baru, 24 catatan a11y (tidak menggagalkan); bukti sweep-full.txt.
- Uji manual Electron nyata (2026-11-19, `apps/desktop/test/u0-manual-interaksi.mjs`, data seed sementara, klik mouse CDP, terang+gelap, 1280x800): 24/24 lulus. Header, sidebar, badge Inbox (tint /8), placeholder "Reply to Works…" sama sebelum dan sesudah muat ulang; Switch terbalik oleh klik di padding (area klik 26 px); segmen "30 days" terpilih (24 px, teks foreground); tombol baris Inbox 30 px dan klik bereaksi. Chip sitasi: seed tidak punya chip, jadi hanya dihitung dari kelas (16+8=24 px), tidak diuji interaktif. Temuan dan perbaikan: tombol keputusan dan `btnClass` di `inbox-page.tsx` masih `h-8` buatan tangan (32 px); kini `size="page"` / 30 px. Bukti: `docs/status/komparasi/bukti/22u-0/manual/` (tangkapan layar + hasil.txt). Full sweep (build ulang): 0 kegagalan baru, 24 catatan a11y.
