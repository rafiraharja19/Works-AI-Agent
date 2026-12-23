# Navigasi baru Settings > Teams & bots (irisan N1)

- Status: berjalan (sebagian; berhenti karena batas 2 kali compact, menunggu main chat memecah sisa pekerjaan)
- Diperbarui: 2026-12-24 (sesi 4acd4cd6, claude-sonnet-5-6 effort high)
- Branch / worktree: `navigasi-teams-bots` di `D:\Works-AI-Agent\navigasi-teams-bots`
- Langkah terakhir selesai: daftar Team, halaman Team, halaman Bot, jejak, sub-halaman di URL, Escape, peringatan Soul belum disimpan; tes navigasi baru 5/5 lulus (dua kali jalan).
- Langkah berikutnya: tulis ulang tes lama, gerbang lokal, Electron nyata, screenshot, PR (rincian di bawah).
- Menunggu: main chat / koordinator
- Rencana disetujui: `docs/design/audit-navigasi-settings.md` (N1: baris 44, 54-56, 73), `docs/design/mockup-navigasi-teams-bots.html`, `docs/design/works-design.md` §9 (N-1 sampai N-9)
- Aturan khusus alur: satu PR ke `main`, JANGAN merge; tidak mengubah backend, isi kartu halaman Bot, atau halaman Settings lain.

## Kode (semua di `apps/ui/src/`)

- Baru: `components/settings/teams-list.tsx`, `components/settings/teams-nav.tsx`, `routes/settings-teams-nav.test.tsx`.
- Diubah: `components/settings/team-section.tsx`, `bots-section.tsx` (`BotsSection` diganti `BotPage`), `bot-docs.tsx` (`useBlocker`), `lib/settings-index.ts` (`page: "team" | "bot"`), `routes/settings.tsx`.

## Hasil pemeriksaan saat serah terima

- `settings-teams-nav.test.tsx`: 5/5 lulus. Sebelum implementasi 5/5 gagal.
- `tsc --noEmit`: 1 galat, `components/settings/bots-section.test.tsx` masih mengimpor `BotsSection`.
- ESLint pada berkas yang diubah: 0 galat, 1 peringatan (`teams-nav.tsx:12`, react-refresh/only-export-components).
- Belum dijalankan: tes lama di `components/settings/`, `lib/settings-index.test.ts`, `settings-panes` test, lint penuh, build, Electron, screenshot.

## Sisa pekerjaan

1. Tulis ulang `team-section.test.tsx` dan `bots-section.test.tsx` untuk UI baru (masih memakai radio "Bots", "Open Editor", `BotsSection`). Jalankan `lib/settings-index.test.ts`.
2. `components/bots/bot-first-screen.tsx` (`handleOpenSettings`, sekitar baris 299): tombol "Settings" di panel chat masih membuka `models`; arahkan ke `{section:"teams", team, bot}`. Jangan ubah `workspace-tab-viewport.tsx` (wilayah worker lain).
3. Perbaiki skrip Electron di `apps/desktop/test/` yang mencari kontrol lama: `35-6b-soul-memory-interaksi.mjs` (~114), `35-7-team-settings-interaksi.mjs` (~115), `35-7b-satu-halaman-interaksi.mjs` (~109, ~264, ~300 "Back to bots"), `35-8b-templates-interaksi.mjs` (~101).
4. `npm run typecheck -w @works/ui`, `npm run lint -w @works/ui`, Vitest per folder `--maxWorkers=2`, build.
5. Electron nyata dengan `WORKS_DATA_DIR` sementara: 3 Team berisi 0, 1, 12 Bot; daftar ke Team ke Bot dan kembali; perubahan belum disimpan; tautan langsung; tombol kembali.
6. Screenshot terang dan gelap 1280, terang 720, krem 1280 untuk daftar, Team, Bot di `docs/design/screenshots/navigasi-teams-bots/`; bandingkan dengan mockup.
7. PR ke `main`, `ci-ok` hijau pada SHA terakhir.

## Catatan untuk laporan akhir

- Tidak ada tombol "Settings" di sidebar Team (tidak ada di `team-list.tsx` maupun mockup). Penggantinya: butir 2.
- Beda dari mockup: daftar memakai judul 24 px dan deskripsi (kontrak N-2 dan tugas; mockup tidak menggambarnya); halaman Team punya kartu Template di antara catatan dan arsip (tugas memintanya; mockup tidak menggambarnya).
- Jebakan tes: tunggu halaman Team termuat (`findByLabelText("Name")`) sebelum mengeklik baris Bot, kalau tidak klik kena daftar yang sedang hilang.
