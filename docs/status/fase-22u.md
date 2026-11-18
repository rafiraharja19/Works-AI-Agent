# Fase 22U: perbaikan UI dari audit UI 2026-11-17
- Status: berjalan
- Diperbarui: 2026-11-18 (sesi U-0, Sonnet 5.5)
- Branch / worktree: fase-22-u0-lapis-dasar di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-0-lapis-dasar-2cf725
- Langkah terakhir selesai: kode U-0; typecheck, lint, vitest per folder hijau; `test:ui-sweep --tier quick` 0 kegagalan baru; 36 tangkapan layar (6 layar x terang/gelap x 720/1280/1920) di docs/status/komparasi/bukti/22u-0/
- Langkah berikutnya: PR ke main, tunggu ci-ok, lalu berhenti untuk izin merge pemilik
- Menunggu: izin merge pemilik. Keputusan pemilik 2026-11-19: daftar primary disetujui apa adanya; tombol baris Inbox `size="page"` 30 px (dicatat di apple-design.md §11)
- Rencana disetujui: docs/design/rencana-fase-22.md (bagian 22U, baris U-0)
- Bahan: docs/design/apple-design.md §11 baris 2026-11-18
- Aturan khusus alur: satu irisan = satu PR; GU2 (10 irisan halaman) menunggu U-0 di-merge

## Catatan
- Primary yang dipertahankan (satu per berkas tampilan): Add memory, Install a skill, New scheduled task, aksi kepala pane Settings, tombol dialog, kartu pertanyaan. Diturunkan: Approve (Skills/Tools/Catalog), Run now, Save/Search Memory, submit form Reminders/Workflows/Catalog/Jobs.
- 26 elemen tetap `border border-border` karena punya `hover:border-*`/`focus:border-*`.
- Sisa dari plan yang belum: tidak ada tombol `size` baru; `size` md/sm/page/icon sudah ada, kelas tempelan (min-h-9/10, h-5 px-1) diganti ukuran yang ada.
- Kontras (`test:ui-sweep --tier kontras`, terang+gelap, 1280): 0 kegagalan baru; bukti `docs/status/komparasi/bukti/22u-0/kontras.txt|json`. Temuan lama (bukan dari U-0, berkas tidak diubah): badge Inbox "11" di sidebar (`app-sidebar.tsx:59`, `text-accent` di `bg-accent/12`) 4.36-4.37:1, di baris aktif Inbox 3.6-3.91:1; pil "New" di palet perintah Settings (`settings.tsx:228`) 4.36-4.37:1. Perlu >= 4.5. Menunggu keputusan visual pemilik.
