# Navigasi baru Settings > Teams & bots (irisan N1)

- Status: berjalan (sesi 2 dari 3 selesai: tes, tombol Settings di chat, skrip Electron, gerbang lokal)
- Diperbarui: 2026-12-24 (sesi 454ab805, claude-sonnet-5-6 effort high)
- Branch / worktree: `navigasi-teams-bots` di `D:\Works-AI-Agent\navigasi-teams-bots` (`origin/main` sudah di-merge sampai 84e88278)
- Langkah terakhir selesai: gerbang lokal hijau; tujuh skrip Electron lama disesuaikan dan lulus di Electron nyata.
- Langkah berikutnya: sesi 3 (Electron skenario N1, screenshot, PR).
- Menunggu: main chat / koordinator
- Rencana disetujui: `docs/design/audit-navigasi-settings.md` (N1: baris 44, 54-56, 73), `docs/design/mockup-navigasi-teams-bots.html`, `docs/design/works-design.md` §9 (N-1 sampai N-9)
- Aturan khusus alur: satu PR ke `main`, JANGAN merge; tidak mengubah backend, isi kartu halaman Bot, atau halaman Settings lain. Tombol segmen pemilih nilai (Answer style, Permission mode) tidak diubah di sini; itu irisan terpisah.

## Kode (semua di `apps/ui/src/`)

- Baru: `components/settings/teams-list.tsx`, `components/settings/teams-nav.tsx`, `routes/settings-teams-nav.test.tsx`, `components/bots/bot-first-screen.test.tsx`.
- Diubah: `components/settings/team-section.tsx`, `bots-section.tsx` (`BotsSection` diganti `BotPage`), `bot-docs.tsx` (`useBlocker`), `team-form.tsx` (`DraftText`), `components/bots/bot-first-screen.tsx`, `lib/settings-index.ts` (`page: "team" | "bot"`), `routes/settings.tsx`.

## Hasil pemeriksaan sesi 2

- `tsc --noEmit`: lulus.
- ESLint seluruh `apps/ui`: 0 galat, 87 peringatan `react-refresh/only-export-components`.
- Build `@works/ui`: selesai (peringatan ukuran chunk dan `::highlight`).
- Vitest `--maxWorkers=2`: `components/settings` 482/482, `routes` 72/72, `lib` 608/608, `components/bots` 40/40. Suite penuh belum dijalankan (diserahkan ke CI).
- Electron nyata (data sementara, screenshot ke folder sementara, tidak di-commit): `35-6b` 20/20, `35-7` 19/19, `35-7b` 37/37, `35-8b` 20/20, `36-0a` 146/146, `full-access-31d2` 0 kegagalan, `desain-e2 after` 0 kegagalan.
- CI: belum ada run (belum ada PR).

## Tes lama

- Semua tes lama di `team-section.test.tsx` dan `bots-section.test.tsx` dipindah ke UI baru. Tidak ada tes yang dihapus.
- Dua asersi dihapus dari tes 31d.2: klik radio "Bots" (kontrolnya sudah tidak ada) dan jumlah lencana "header saja" (sekarang satu halaman; asersi header + satu Bot tetap ada).
- `bot-docs.test.tsx` memalsukan `useBlocker` karena merender tanpa router; perilaku penahan diuji di `settings-teams-nav.test.tsx`.

## Cacat yang ditemukan dan diperbaiki

- N-9: nilai `DraftText` yang tidak sah atau ditolak server (misalnya anggaran "abc") hilang diam-diam saat pindah halaman. Sekarang muncul dialog "Discard unsaved changes?".

## Sisa pekerjaan (sesi 3)

1. Electron nyata dengan `WORKS_DATA_DIR` sementara: 3 Team berisi 0, 1, 12 Bot; daftar ke Team ke Bot dan kembali; perubahan belum disimpan; tautan langsung; tombol kembali.
2. Screenshot terang dan gelap 1280, terang 720, krem 1280 untuk daftar, Team, Bot di `docs/design/screenshots/navigasi-teams-bots/`; bandingkan dengan mockup; kirim ke pemilik.
3. PR ke `main`, `ci-ok` hijau pada SHA terakhir.

## Catatan untuk laporan akhir

- Celah yang diketahui, belum diperbaiki: editor daftar yang sedang terbuka (Folders, Tools, Skills, Connectors) dibuang tanpa peringatan saat pindah halaman.
- Skrip Electron lama menulis screenshot ke folder `docs/design/screenshots/` milik fasenya bila tanpa argumen. Beri argumen folder sementara saat menjalankannya.
- Tidak ada tombol "Settings" di sidebar Team (tidak ada di `team-list.tsx` maupun mockup). Penggantinya: tombol "Settings" di layar pertama chat Bot kini membuka halaman Bot itu.
- Beda dari mockup: daftar memakai judul 24 px dan deskripsi (kontrak N-2 dan tugas; mockup tidak menggambarnya); halaman Team punya kartu Template di antara catatan dan arsip (tugas memintanya; mockup tidak menggambarnya).
- Jebakan tes: tunggu halaman Team termuat (`findByLabelText("Name")`) sebelum mengeklik baris Bot, kalau tidak klik kena daftar yang sedang hilang.
- Commit sesi 2 sebelum commit status ini tercatat dengan penulis "unknown" (tanpa `-c user.name`); squash merge menyatukannya.
