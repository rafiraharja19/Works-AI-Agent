# T2b: halaman Skills & tools tanpa tab
- Status: **halaman selesai dan sudah diuji di Electron; belum ada PR.** Sesi 3 berhenti karena compact kedua. **CI akan merah** sampai butir A di bawah diperbaiki.
- Diperbarui: 2026-12-24 (worker Orca task_28e9e42b540a, Sonnet 5.6)
- Branch / worktree: `t2b-skills-tools` di `D:\Works-AI-Agent\t2b-skills-tools`
- Acuan: `docs/design/mockup-memory-skills.html` (rinci), `docs/design/mockup-tasks-memory-skills-tanpa-tab.html` (gaya), "Sesi 2" di `docs/status/t2-memory-skills.md`

## Selesai
- Sesi 1: daftar satu halaman, rincian, tambah, tinjau, Catalog dan Sources; alamat lama `?tab=` / `?item=` dialihkan. Usulan skill dari Learning masuk kotak Waiting. Inbox membuka halaman tinjau; tool dan plugin tanpa Approve langsung (keputusan pemilik 24 Desember 2026). 12 skrip `apps/desktop/test/` mengikuti halaman baru (`8eefbf55`).
- `origin/main` digabung (`2378e912`, membawa 34.18b-2).
- Catalog dan Sources dirapikan sesuai mockup (`8563e0b4`):
  - Catalog berupa daftar ringkas; tier, lisensi, sumber, dan "Missing" ada di `/skills-tools/catalog/$item`.
  - "Installed from the catalog" pindah ke rincian skill: kartu "From the catalog" dan baris "Remove from catalog" di kartu Delete.
  - Tambahan di luar mockup: kartu "Left in the catalog" di Sources, untuk butir disetujui yang tidak punya halaman (skill-nya sudah dihapus, atau impor bukan skill). Tanpa itu, fungsi hapus dari katalog hilang dan butir itu tidak bisa diimpor ulang.
- Pencarian Settings menemukan Plugins dan membuka daftar plugin (`2cdbf13a`).
- Cacat jarak yang terlihat di screenshot diperbaiki (`1ad48b15`): kartu Catalog sources menempel, sisa jarak 40 px di atas halaman anak, ukuran teks grup kosong.

## Verifikasi sesi 3
- `settings-panes` + `settings-index`: 33 lulus. `tsc --noEmit` lulus, lint bersih (sesudah `2cdbf13a`).
- `skills-tools` + `catalog-tab`: 49 lulus, 0 gagal; `tsc` lulus; lint 4 berkas bersih (sesudah `1ad48b15`).
- Folder `src/routes` + `src/components`: 1950 lulus, **1 gagal** (lihat A), 252 berkas.
- `npm run build` (apps/ui): exit 0, hanya peringatan ukuran chunk.
- Electron: 16 tangkapan, gelap dan terang, 1280 px dan 720 px; tanpa gulir mendatar, tanpa tombol tab. Satu teks terpotong disengaja (deskripsi Catalog, 2 baris).
- Lembar: `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/skills-gelap.png` dan `skills-terang.png` (dibuat sebelum koreksi B).
- `origin/main` maju satu commit (`6094f643`); `git merge-tree` tidak menunjukkan konflik.
- Skrip desktop, PR, CI: **tidak dijalankan**.
- Terlihat di screenshot, tidak diperbaiki (bukan dari branch ini): tombol "Not now" di Inbox 2 px lebih pendek; kepala Inbox dekat bilah atas.

## Sisa, berurutan
**A. Tes gagal (wajib sebelum PR).** `apps/ui/src/components/settings/primary-buttons.test.ts` "tiap `<Button>` menulis variant": dua `<Button>` tanpa `variant` di `components/knowledge/catalog-tab.tsx` (baris 151 "Scan repository" dan 287). Tambah `variant="secondary"`.

**B. Tiga koreksi tampilan dari koordinator (sebelum PR, satu commit). Belum ada kode yang diubah.**
1. Daftar: jarak kotak cari ke kotak "Waiting for your approval" harus sama dengan jarak antarkelompok (40 px), pada 1280 dan 720 px. Letak: `skills-tools-list.tsx`, `<div className="mt-9 flex flex-col gap-6">`; sekarang kena `.pane-card + *` 0,75 rem di `styles.css`.
2. Tinjau tool: label pemeriksaan tampil dalam bahasa Inggris lewat satu peta di UI saja ("Layout", "Container", "Dependencies", "Function tests", "Reviewer", "Independent tests", dan seterusnya). Kode tak dikenal tampil apa adanya; pemeriksaan gagal tetap jelas. Tes terfokus ditulis dulu. Lencana dirender `WaitingCard` (`tools-section.tsx`). Kode backend (`supervisor/pipeline.py`): `gerbang:<nama>` (layout, manifest, code, dependencies, tests, name, secrets, injection, kontainer), `dependensi`, `uji-fungsi`, `penilai`, `uji-independen`.
3. Catalog sources: isian "Your own catalog folder" harus bergaris seperti "Repository URL" (`border-emphasis`, radius 8; works-design.md baris 359). Itu `components/ui/path-picker.tsx`, dipakai juga oleh skills-tab, access, developer, plugins, dan job-permissions; periksa sebelum mengubah komponen bersama.

Sesudah B: ambil ulang hanya gambar yang berubah (daftar 1280 dan 720, tinjau tool, Sources; dua tema) lalu perbarui kedua lembar. Skrip ada di `C:/Users/user/AppData/Local/Temp/claude/3a4ac39819a0ff08/d9a4a5ee-86c6-4ce5-9301-c6db946a1ca7/scratchpad/` (`shots.mjs`, `seed.py`, `sheet.py`, gambar mentah di `raw/`); folder sementara, bisa hilang. Lalu balas pesan koordinator `msg_ace9cc4c15ef`.

**C. PR ke `main`** (daftar periksa works-design.md §13 dan ringkasan mockup), kawal sampai `ci-ok` hijau pada SHA terakhir. Jangan merge. Gambar tidak di-commit.

**D. Skrip desktop (butir 4 tugas, belum dimulai).** `22u-knowledge-interaksi.mjs`, `p11-2t2-tab-knowledge.mjs`, `l4-6-knowledge-interaksi.mjs` masih mengharapkan segmen Knowledge lama. Jalankan hanya skrip yang menyentuh Skills & tools, Memory, dan Inbox, satu per satu. Kegagalan yang juga terjadi di `main` dicatat saja.

## Fungsi lama yang belum punya tempat / celah
- Isian env untuk tool yang sudah aktif: API tidak menyediakan `env_set` (UI lama juga tidak).
- Connector yang tidak tersambung tidak muncul di daftar Connectors.
