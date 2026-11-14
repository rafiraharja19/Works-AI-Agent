# 11.2t1 Tab Tasks bergaya Settings: laporan

Branch `fase-14b-p11-2t1-tab-tasks`. Pola: [p11-2t0/laporan.md](../p11-2t0/laporan.md); keputusan P12/P13/P19–P21 di [rencana-p11-2-perbaikan.md](../../../design/rencana-p11-2-perbaikan.md).

## Yang diubah (5 berkas sumber, tes tidak perlu diubah)
| Berkas | Pemetaan |
|---|---|
| `jobs-tab.tsx` | `Card` → `PaneHeading` + `PaneCard`. Tiap job = `Row` (nama+badge, jadwal, next/last, instruksi) + `PaneBlock` aksi rata kanan (Run now primary; Pause/Resume/Edit/History/Delete secondary). "New scheduled task" = `PaneBlock` rata kanan di dasar kartu. Form (baru/edit) = kelompok sendiri di bawah daftar: Name dan instruksi `FormRow`; Repeat/When/Time/Every/limit/steps/catch-up = `Row` kontrol-kanan (w-24/40/56/64); Days, Notify = `PaneBlock` + `fieldset`; cron dan mode `FormRow`; Cancel kiri, Create/Save kanan. Riwayat run = `Row` per run |
| `job-permissions.tsx` | Kelompok "Permissions" (`PaneHeading` + badge, `PaneNote`), `FormRow` folder/perintah, `Row` max actions, tombol `page` rata kanan. `<section>` → `<div role="group">` agar judul tidak berada di dalam `section` kartu |
| `workflows-tab.tsx` | Daftar workflow = `Row` (input w-44 + Run/Edit/Delete); editor = `FormRow` Name/Steps (textarea mono 13) + aksi Close kiri, Create/Save kanan; Runs = kelompok kedua, tiap run `Row` + `PaneBlock` langkah |
| `activity-tab.tsx` | Filter = `PaneBlock` tombol `page`; item = `Row` (badge+judul, sumber · alasan · waktu, ringkasan), Stop/Open di kanan |
| `log-tabs.tsx` | Notifications: `Row` "N unread" + Mark all read, item `Row`. Audit: filter `Row` (input w-56 + Filter), entri `Row` + blok `CodeView` terbuka di `PaneBlock` |

Fondasi 11.2t0 (`styles.css`, `kit.tsx`, `ui/button.tsx`, `page-shell.tsx`) tidak disentuh. `components/knowledge/*` tidak disentuh.

## Keputusan kecil (di dalam P21, tidak ada varian baru)
1. Aksi baris job (5 tombol) tidak muat di kanan `Row` pada 768 px → ditaruh di `PaneBlock` rata kanan tepat di bawah baris job (garis pemisah antar-keduanya dihilangkan).
2. Form job dibuka di bawah daftar sebagai kelompok bertajuk ("New scheduled task" / "Edit <nama>") dengan Permissions sebagai kelompok berikutnya; sebelumnya form di dalam kartu daftar.
3. Select mode "How it works unattended" memakai `FormRow` selebar kartu (label opsi panjang).
4. Judul kelompok kartu lama "Activity", "Notifications", "Audit log" dengan `description` panjang → note ringkas di samping judul; kalimat dipersingkat (Activity, Workflows).

## Uji (hasil)
- vitest `src/components/tasks`: 17/17 lulus tanpa mengubah tes. `tsc --noEmit` dan `eslint src/components/tasks` bersih.
- `test:ui-sweep --tier quick`: 0 kegagalan baru.
- Electron nyata (`apps/desktop/test/p11-2t1-tasks-interaksi.mjs`, `WORKS_DATA_DIR` sementara): **280/280 cek lulus**. Lima tab × keadaan kosong dan berisi (2 job, 2 workflow), plus form New, Edit (dengan Permissions), History, editor Workflow; terang+gelap, 1280 dan 1712. Per keadaan: tombol 30/13, input/select 32/14, teks terkecil ≥ 12, isi 768 tanpa gulir mendatar, semua `h2` kelompok di luar `section`.
- PNG 56 berkas `p11-2t1-sesudah-{kosong,berisi}-*.png` + `metrik-sesudah.json` di folder ini. Tangkapan sebelum tidak dibuat (kode lama dimuat di `p11-2m` bagian 4).

## Belum/Tidak dicek
- Notifications, Audit log, dan Activity terisi tidak diuji berisi: seed demo tidak menghasilkan notifikasi/audit/run, dan membuatnya butuh job/workflow berjalan lewat model. Keadaan kosong dan struktur baris diperiksa lewat kode + tes vitest saja; kartu Runs workflow (waiting/paused/failed) hanya lewat vitest.
- Lebar < 900 px dan Interface text size small/large tidak difoto.
- `Select`/`DateTimeField` dalam keadaan terbuka (popover) tidak difoto.
- `Checkbox` mempertahankan gaya lama (kit); tidak ada keputusan P12–P21 tentang ukurannya.
