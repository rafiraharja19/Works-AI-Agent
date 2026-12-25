# 36.11c: pilihan Teams dan Recents, klik kanan, menyeret di sidebar

- Status: kode dan verifikasi layar selesai; [PR #1156](https://github.com/rafiraharja19/Works-AI-Agent/pull/1156) dibuka, belum merge.
- Diperbarui: 2026-12-25
- Branch / worktree: `fase-36-11c-teams-recents` / `D:\Works-AI-Agent\fase-36-11a-sidebar` (dipakai ulang)
- Langkah terakhir selesai: implementasi SB-7, SB-8, SB-10, SB-11, titik awal Teams first/Compact, satu area gulir.
- Langkah berikutnya: tinjauan dan merge PR.
- Menunggu: `ci-ok` dan peninjau.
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
- Susunan bawaan (keputusan koordinator): Recents punya tinggi minimum `min(240px,70%)`, Teams menyusut dan bergulir sendiri. Ini memperbaiki cacat lama: dengan 31 Team, Recents terjepit dan saringan kanalnya menimpa Settings.

## Alasan snapshot DOM berubah (tulis di PR)

Empat snapshot `app-sidebar-*.html` hanya bertambah atribut `draggable` dan `data-sidebar-item`, satu pembungkus `<div class="contents">` untuk menu klik kanan dan seret, serta kelas tinggi minimum Recents dan pembungkus gulir (perbaikan cacat lama). Dengan sedikit Team tampilan tidak berubah.

## Hasil verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Tes ditulis dulu | 18 gagal dari 68 sebelum kode ada |
| Vitest terfokus sesudah kode | 116 lulus, 5 gagal (1 id Team di tes, 4 snapshot); sesudah diperbaiki `arrange` + DOM 14 lulus |
| Vitest luas (`sidebar settings bots text-sweep design-tokens`) | 863 lulus, 0 gagal |
| Typecheck | exit 0 |
| Lint | belum dijalankan |
| Build, Electron, screenshot, 30 Team dan 200 chat | belum dijalankan |

## Verifikasi layar (sesi 2)

| Pemeriksaan | Hasil |
|---|---|
| Lint, typecheck, build | exit 0 |
| Skrip Electron `36-11c-teams-recents-interaksi.mjs` | LULUS di terang dan gelap, 1280 dan 720, sesudah merge `main` |
| 31 Team di susunan bawaan, tinggi 800 dan 600 | Gagal sebelum perbaikan (Recents 23 px dan 0 px), lulus sesudahnya |
| Seret Recents di 720 terang | Sekali tidak dimulai, lulus pada ulangan |

Screenshot: `docs/design/screenshots/36-11c-teams-recents/`.

Batas lama yang tidak diubah: sidebar hanya memuat 30 percakapan terbaru (`CONVERSATION_LIST_LIMIT`), jadi "All chats" dan "Latest activity" hanya melihat 30 itu.

## Catatan

- `node_modules` sudah junction ke `fase-34-19b-tampilan-asli`; jangan tulis ke dalamnya.
- `rtk vitest` tidak bisa mem-parse keluarannya; baca `apps/ui/.vitest/json/output.json`.

## Serah terima: tinjauan PR #1156 (`task_9e1c62971925`), BELUM dikerjakan

Sesi berhenti karena batas 2 kali compact. Belum ada kode yang diubah; `ci-ok` terakhir hijau pada `2ab5a5d77`.

1. Label jumlah chat salah: `apps/ui/src/components/settings/sidebar-section.tsx` (~baris 213) menulis "All chats", padahal
   daftar dibatasi `CONVERSATION_LIST_LIMIT` (30, `apps/ui/src/lib/conversations.ts:69`; jangan diubah). Ganti labelnya menjadi
   `` `Latest ${CONVERSATION_LIST_LIMIT}` ``; `value: "all"` tetap. Tulis tes gagal dulu di `sidebar-section.test.tsx` (dekat baris 110).
   Sebutkan bahwa ini menyimpang dari teks mockup ("All chats"), lalu sesuaikan juga kalimat batas di dokumen ini dan di badan PR.
2. Screenshot kartu Teams dan Recents di Settings › Sidebar beserta Preview, terang dan gelap, 1280 dan 720 px, ke
   `docs/design/screenshots/36-11c-teams-recents/`. Pola skrip: `apps/desktop/test/36-11b-settings-sidebar-interaksi.mjs`
   (`#/settings?section=sidebar`, `shootPane`); bangun UI dulu. Cocokkan dengan `docs/design/mockup-sidebar-kustom.html` baris 263-264.
3. Jalankan `text-sweep.test.ts` dan tes `sidebar`, push, kawal `ci-ok`, laporkan SHA. Tidak ada perubahan lain; jangan merge.
