# Laporan 14b-L L3.13a PathPicker di Access, folder izin job, impor agent

- Branch: `fase-14b-l3-13a-simpan-otomatis` (base `fase-14b-3c-integrasi`). `PathPicker` tidak diubah (memakai `onCommit` dari L3.13b).
- **Access › Allowed folders**: kolom "Folder path" kini `PathPicker` (Browse… di desktop). Browse hanya mengisi kolom; izin baru diberikan lewat tombol **Allow folder** (tanpa simpan otomatis, lihat keputusan).
- **Folder izin job** (`tasks/job-permissions.tsx`): di bawah "Folders it may read/change" ada isian `PathPicker` "Add a folder…": Browse, atau ketik lalu Enter/blur, menambahkan satu baris ke daftar. Persetujuan tetap Review lalu Approve (amplop berhash).
- **Impor agent** (`developer-section.tsx`, kartu Import): kolom Folder = `PathPicker`; Scan tetap eksplisit.
- Tes: `access-section.test.tsx` (Browse mengisi kolom, tanpa POST), `job-permissions.test.tsx` (tambah baris dengan Enter, tanpa tombol Approve); `src/components/settings` 264 + `tasks` 32 + `routes` 46 lulus; tsc bersih; `design-tokens` + `motion` 123 lulus; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-13a-pathpicker-interaksi.mjs`): 6/6 lulus terang + gelap 1280 (Access dan Import menampilkan kolom + Browse…). Dialog sistem tidak bisa digerakkan skrip; jembatan `window.works.desktop` beku sehingga `pickFolder` tidak bisa diganti: pilihan folder diuji di vitest. Form izin job tidak diuji di Electron (butuh jadwal; diuji di vitest). Tangkapan: `light|dark-access.png`, `light|dark-import.png`.
