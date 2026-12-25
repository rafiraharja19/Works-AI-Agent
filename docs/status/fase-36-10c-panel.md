# 36.10c: panel dan tombol resource manager (serah terima)

Cabang `fase-36-10c-panel`, worktree `D:/Works-AI-Agent/fase-36-10b-stop`. Sesi 2: kode dan uji layar selesai; menunggu `ci-ok` dan persetujuan screenshot pemilik.

Acuan: `docs/design/rencana-resource-manager.md` (RM-1 sampai RM-11, baris 36.10c), `docs/design/mockup-resource-manager.html`, `docs/status/fase-36-10b-stop.md` (bentuk API).

## Keputusan yang berlaku

- Sakelar "Works" / "This PC" mengikuti mockup (RM-11, koreksi koordinator). Brief awal yang meminta menu pilihan sudah dibatalkan. Pilihan terakhir diingat. Tidak perlu dicatat sebagai selisih di PR.
- Titik memori: satu pembacaan per menit selama jendela Works terlihat, polling 2 detik hanya saat panel terbuka. Galat tidak memunculkan apa pun.
- Tombol Stop tampil juga pada tab browser yang dibuka pemilik, dengan konfirmasi bila backend memintanya. Mockup tidak menggambarnya: catat di PR.

## Sudah selesai (sudah di-commit)

- `apps/ui/src/lib/resources.ts`: tipe, panggilan API, ingatan tampilan, nada memori, format, pohon tim.
- `apps/ui/src/components/resources/resource-panel.tsx`: panel dengan tampilan Works dan This PC, sakelar, Stop, "Not in use" dan Stop all, keadaan memuat, kosong, dan gagal.
- `apps/ui/src/components/resources/resource-button.tsx`: tombol, popover, titik memori.
- `apps/ui/src/components/resources/resource-panel.test.tsx`: 14 tes.
- `apps/ui/src/lib/terminal/session.ts`: `terminalTabByPty`.
- `apps/ui/src/components/app-sidebar.tsx`: tombol di kaki sidebar, tidak ada di web jarak jauh. Tiga snapshot diperbarui (hanya kaki sidebar yang berubah).
- `origin/main` sudah digabung (termasuk #1147), tanpa konflik.

## Hasil verifikasi sejauh ini

- `resource-panel.test.tsx`: 14 lulus. Tes sakelar dan titik gagal dulu (9 lulus, 5 gagal) sebelum kodenya. Sebelas tes pertama tidak pernah dijalankan terhadap kode yang belum ada.
- Sebelum sakelar dan tombol sidebar: panel, `text-sweep`, `design-tokens`, `arbitrary-sizes`, `lib/terminal`: 206 lulus.
- Sesudah tombol dipasang: `app-sidebar-dom` 4 lulus sesudah snapshot diperbarui.
- Sesudah merge: `npm run typecheck -w @works/ui` lulus. ESLint langsung (`node_modules/.bin/eslint src` dari `apps/ui`): 0 error, 95 warning. `rtk lint src` sempat melaporkan "2 errors"; angka itu tidak terulang pada ESLint langsung.

## Sesi 2 (selesai)

- Tes terkait sidebar, `text-sweep`, `design-tokens`, `arbitrary-sizes`, panel: 405 tes, 2 gagal (bobot huruf, teks "Showing Works"); sesudah diperbaiki tiga berkas terdampak 190/190 lulus. Typecheck, ESLint (0 error, 95 warning), build lulus.
- `node apps/desktop/test/36-10c-panel-interaksi.mjs`: 76 ok, 0 gagal. Stop nyata hanya pada terminal dan tab buatan tes; screenshot memakai data tiruan.
- Temuan: di mesin yang sibuk, bacaan pertama `/api/resources` di renderer bisa makan sekitar 100 detik (panel menampilkan "Reading running processes…"). Header tiba di bawah 100 ms dan `/api/conversations`, `/api/bot-queue`, `/api/activity` juga tertunda 12 sampai 51 detik, sedangkan dari Node semuanya di bawah 50 ms. Akar masalahnya belum dicari; di luar cakupan 36.10c.

## Revisi lebar (permintaan pemilik)

Panel 440 px menjadi 352 px (`w-88`), kolom CPU `w-11` dan Memory `w-16`, indentasi 12 px, Stop tinggal ikon (24 px, di kolom CPU; mockup menulis "Stop"). Skrip Electron 87 ok, 0 gagal; Vitest terkait 237 lulus.

## Sisa

Kawal `ci-ok`, persetujuan screenshot pemilik, merge oleh koordinator.

## Catatan lingkungan

`node_modules` worktree ini adalah junction ke `D:\Works-AI-Agent\fase-34-19b-tampilan-asli\node_modules`. Jangan menulis ke dalamnya.
