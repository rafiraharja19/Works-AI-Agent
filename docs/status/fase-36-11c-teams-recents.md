# 36.11c: pilihan Teams dan Recents, klik kanan, menyeret di sidebar

- Status: kode selesai dan di-push; verifikasi belum lengkap; PR belum dibuka. Sesi worker berhenti karena batas 2 kali compact.
- Diperbarui: 2026-12-25
- Branch / worktree: `fase-36-11c-teams-recents` / `D:\Works-AI-Agent\fase-36-11a-sidebar` (dipakai ulang)
- Langkah terakhir selesai: implementasi SB-7, SB-8, SB-10, SB-11, titik awal Teams first/Compact, satu area gulir.
- Langkah berikutnya: lihat "Sisa pekerjaan".
- Menunggu: main chat memecah atau mengirim ulang sisa pekerjaan.
- Rencana disetujui: ya, 2026-12-25 ([rencana-sidebar-kustom.md](../design/rencana-sidebar-kustom.md)).
- Bahan: [mockup-sidebar-kustom.html](../design/mockup-sidebar-kustom.html); dasar [36.11b](fase-36-11b-settings-sidebar.md).

## Isi

- `lib/sidebar-layout.ts`: pilihan baru (`teamSort`, `teamPreview`, `teamHideQuiet`, `chatGroup`, `chatLimit`, `starred`, `channelFilter`), `arrangeTeams`, `moveSidebarItem`, `hiddenMessage`.
- `components/sidebar-arrange.tsx` (baru): klik kanan, Shift+F10, menyeret, Urungkan, pengumuman pembaca layar.
- `components/app-sidebar.tsx`: atribut `data-sidebar-item`, satu area gulir bila susunan blok bukan bawaan.
- `components/bots/team-list.tsx`, `components/sidebar-recents.tsx`: menerapkan pilihan.
- `components/settings/sidebar-section.tsx`: kartu Teams dan Recents; titik awal mengatur pilihan Teams.
- `styles.css`: garis penanda tempat jatuh saat menyeret.
- Tes: `app-sidebar-arrange.test.tsx` (baru), tambahan di `sidebar-layout`, `sidebar-recents`, `sidebar-section`.

## Keputusan desain

- Team yang dipin tetap di atas saat diurutkan.
- "Sepi" berarti sinyal idle tanpa izin dan pertanyaan; Team aktif dan yang menunggu izin tidak disembunyikan.
- Sebelum sinyal termuat, Team sepi tersembunyi sebentar (hanya bila "Hide quiet teams" dinyalakan).
- Satu area gulir hanya bila blok berbeda dari `teams,recents`.

## Alasan snapshot DOM berubah (tulis di PR)

Empat snapshot `app-sidebar-*.html` hanya bertambah atribut `draggable` dan `data-sidebar-item`, serta satu pembungkus `<div class="contents">` untuk menu klik kanan dan seret. Tidak ada perubahan tampilan.

## Hasil verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Tes ditulis dulu | 18 gagal dari 68 sebelum kode ada |
| Vitest terfokus sesudah kode | 116 lulus, 5 gagal (1 id Team di tes, 4 snapshot); sesudah diperbaiki `arrange` + DOM 14 lulus |
| Vitest luas (`sidebar settings bots text-sweep design-tokens`) | belum dibaca |
| Typecheck | belum dibaca |
| Lint | belum dijalankan |
| Build, Electron, screenshot, 30 Team dan 200 chat | belum dijalankan |

## Sisa pekerjaan

1. Baca atau ulangi Vitest luas dan typecheck, lalu lint.
2. `npm run build -w @works/ui`.
3. Skrip `apps/desktop/test/36-11c-teams-recents-interaksi.mjs`, contoh dari `36-11b-settings-sidebar-interaksi.mjs`: terang dan gelap, 1280x800, 720x800, 720x600, tanpa gulir mendatar, klik kanan dan Shift+F10, seret asli, 30 Team dan 200 chat.
4. Screenshot ke `docs/design/screenshots/36-11c-teams-recents/`.
5. Branch tertinggal dari `origin/main` (3 commit saat dicek); merge bila PR konflik.
6. Buka PR ke `main`, kawal `ci-ok`, jangan merge. Kirim `worker_done`.

## Catatan

- `node_modules` sudah junction ke `fase-34-19b-tampilan-asli`; jangan tulis ke dalamnya.
- `rtk vitest` tidak bisa mem-parse keluarannya; baca `apps/ui/.vitest/json/output.json`.
