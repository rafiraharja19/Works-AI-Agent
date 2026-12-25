# 36.10c: panel dan tombol resource manager (serah terima)

Cabang `fase-36-10c-panel`, worktree `D:/Works-AI-Agent/fase-36-10b-stop`. PR belum dibuka. Sesi berhenti karena sudah dua kali compact.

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

## Sisa pekerjaan

1. Jalankan tes yang memakai `AppSidebar` sesudah merge (`ResourceButton` memakai `useQuery`, jadi sebagian mungkin butuh `QueryClientProvider`): `add-to-chat-sources`, `app-sidebar*`, `app-toolbar`, `bots/create-team-bot`, `bots/team-list`, `feature-boundary`, `settings/sidebar-section`, `side-chat-main-bridge`, `sidebar-recents`, `workspace/workspace-split-view`, `workspace/workspace-tab-bar`, `workspace/workspace-tab-context-menu`, `lib/app-shell`, `lib/workspace/team-layout`, `routes/settings-panes`, `routes/tabs-toolbar`.
2. Jalankan ulang `text-sweep.test.ts` dan `design-tokens.test.ts`.
3. Tambah baris cakupan logo di `docs/design/cakupan-logo-penyedia.md`.
4. `rtk vite build`, lalu uji Electron terang dan gelap, 720 dan 1280 px, keyboard (sakelar dan Stop). Periksa khusus: dialog konfirmasi tampil di atas panel, dan fokus popover pada sidebar sempit (`useModalPanelFocus`). Stop hanya pada proses, tab, dan terminal buatan tes sendiri.
5. Screenshot dengan data tiruan ke `docs/design/screenshots/fase-36-10c-panel/`.
6. Buka PR ke `main`: checklist works-design §13, ringkasan berdampingan dengan mockup, Stop pada tab pemilik, ambang program kecil 100 MB. Kawal sampai `ci-ok` hijau. Jangan merge.

## Catatan lingkungan

`node_modules` worktree ini adalah junction ke `D:\Works-AI-Agent\fase-34-19b-tampilan-asli\node_modules`. Jangan menulis ke dalamnya.
