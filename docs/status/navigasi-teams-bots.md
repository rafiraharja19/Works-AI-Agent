# Navigasi baru Settings > Teams & bots (irisan N1)

- Status: sesi 3 dari 3 selesai (celah N-9 editor daftar, skrip Electron, screenshot); PR menunggu `ci-ok` dan persetujuan pemilik
- Diperbarui: 2026-12-24 (claude-sonnet-5-6 effort medium)
- Branch / worktree: `navigasi-teams-bots` di `D:\Works-AI-Agent\navigasi-teams-bots` (`origin/main` sudah di-merge sampai 42e99b2f)
- Langkah terakhir selesai: `apps/desktop/test/navigasi-teams-bots-interaksi.mjs` 37/37; screenshot di `docs/design/screenshots/navigasi-teams-bots/`.
- Langkah berikutnya: pemilik memeriksa screenshot, lalu merge PR.
- Menunggu: pemilik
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

## Hasil sesi 3

- Editor daftar (Folders, Tools, Skills, Connectors) dengan perubahan belum disimpan kini memunculkan "Discard unsaved changes?" (tes gagal dulu, lalu lulus).
- Vitest `settings-teams-nav` + `components/settings`: 493/493. `tsc`: lulus. Lint: 0 galat, 87 peringatan. Build: selesai.
- Electron skenario N1: 37/37.
- Belum diperiksa: tombol kembali fisik mouse (diuji lewat `history.back()`); isi halaman Bot di bawah lipatan tidak ada di screenshot; skrip Electron lama dan Vitest `routes`/`lib`/`bots` tidak diulang di sesi 3.

## Catatan untuk laporan akhir

- Celah yang diketahui, belum diperbaiki: di halaman Team, daftar "Show all" terlipat lagi setelah kembali dari Bot (nilai gulir tetap pulih).
- Skrip Electron lama menulis screenshot ke folder `docs/design/screenshots/` milik fasenya bila tanpa argumen. Beri argumen folder sementara saat menjalankannya.
- Tidak ada tombol "Settings" di sidebar Team (tidak ada di `team-list.tsx` maupun mockup). Penggantinya: tombol "Settings" di layar pertama chat Bot kini membuka halaman Bot itu.
- Beda dari mockup: daftar memakai judul 24 px dan deskripsi (kontrak N-2 dan tugas; mockup tidak menggambarnya); halaman Team punya kartu Template di antara catatan dan arsip (tugas memintanya; mockup tidak menggambarnya).
- Jebakan tes: tunggu halaman Team termuat (`findByLabelText("Name")`) sebelum mengeklik baris Bot, kalau tidak klik kena daftar yang sedang hilang.
- Beda lain dari mockup (komponen yang sudah ada, tidak diubah): tanpa ikon mahkota (lencana dan peran "Boss", bukan "Orchestrator"); judul kartu di luar kartu; kartu pertama halaman Bot berjudul "Profile" dan punya "Duplicate to…"; pemilih nilai masih segmen (T6).
- Commit sesi 2 sebelum commit status ini tercatat dengan penulis "unknown" (tanpa `-c user.name`); squash merge menyatukannya.
