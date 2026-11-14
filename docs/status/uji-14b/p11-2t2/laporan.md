# 11.2t2 Tab Knowledge bergaya Settings: laporan

Branch `fase-14b-p11-2t2-tab-knowledge`. Pola: [11.2t0 laporan](../p11-2t0/laporan.md); keputusan P12/P13/P19–P21 di [rencana-p11-2-perbaikan.md](../../../design/rencana-p11-2-perbaikan.md). `components/tasks/*` dan fondasi (kit, `styles.css`, `page-shell`) tidak diubah.

## Pemetaan
| Berkas | Hasil |
|---|---|
| `memory-tab.tsx` | Tiga kelompok: Memory (catatan + baris "Add a memory" → form), Find memories (`FormRow` cari, `Row` Type, aksi kanan), Saved/Matching memories (satu `Row` per memori, badge/metadata di `description`, Restore/Edit/Delete di kanan). Form tambah dan ubah satu komponen `MemoryForm` (teks panjang `FormRow`, Type/Importance `Row` kontrol-kanan, Batal sebelum Simpan). Edit menggantikan baris di kartu yang sama |
| `skills-tab.tsx` | Kelompok Waiting for approval, (Tools), Installed skills, Deleted skills. Usulan/skill: `Row` kepala + `PaneNote` untuk asal/peringatan + aksi rata kanan (Review, Reject, Approve). Pratinjau isi (`CodeView`) di `PaneBlock`. `InstallForm`: Source `Row`, path `FormRow`, aksi kanan |
| `tools-section.tsx` | Dua kelompok (Waiting, In use). Izin = `PaneBlock` berisi daftar; nilai env = satu `Row` per variabel (input 32/14 + Save/Remove); Reject sebelum Approve |
| `catalog-tab.tsx` | Sub-pemilih Recommended/Queued/Installed memakai `SegmentedControl variant="pane"`; kelompok: manifest folder (Sync now, sakelar `Switch` di `Row`, folder `FormRow`, Revoke `Row`), Recommended, Import, Waiting for review, Installed. Sorotan item katalog (`data-catalog-item`/`data-active`) dipertahankan pada pembungkus baris |
| `search-tab.tsx` | Form `FormRow` + aksi kanan; hasil Titles dan Messages masing-masing satu kartu, snippet bertanda di `label`, tombol Open di kanan |

Semua tombol `size="page"`, semua input `pageInput`/`pageTextarea`, `Select` default (32/14). Tanpa `Card`/`Field`/`inputClass` tersisa di `components/knowledge`.

## Keputusan kecil (tidak diatur P12/P13/P19–P21; mohon dicek pemilik)
1. Sub-pemilih Catalog memakai varian `pane` yang sama dengan tab toolbar, ditaruh di atas kelompok (jarak 12).
2. Tombol aksi item (Review/Reject/Approve, Turn off/Versions/Roll back/Delete) di baris bawah kartu rata kanan (aturan P21 untuk aksi banyak); aksi tunggal (Edit/Delete memori, Open, Withdraw, Install) tetap di kanan `Row`. Reject/Batal selalu di kiri aksi utama.
3. Tabel "Permissions" tool tetap daftar dua kolom (`dl`) di dalam `PaneBlock`; kotak berbingkai di dalam kartu dihapus (env, versi, rincian sync dilebur ke baris/blok).
4. Penyorotan item (garis aksen 1,2 dtk) dipindah dari `li` ke `div` pembungkus; gaya sama.

## Uji
- vitest `src/components/knowledge` + `src/routes`: 5 berkas, 46 tes lulus (tes lama tanpa diubah). `typecheck` bersih; `lint` 0 galat (37 peringatan lama).
- `npm run test:ui-sweep -- --tier quick`: 0 kegagalan baru.
- Electron nyata (`apps/desktop/test/p11-2t2-tab-knowledge.mjs`, `WORKS_DATA_DIR` sementara + seed): **60/60 cek lulus** — Memory (kosong, berisi, form tambah, hasil cari, edit), Skills (kosong, berisi, tinjau isi, form pasang), Catalog (Recommended, Queued, Installed kosong/berisi), Search (kosong, hasil); terang + gelap, 1280 dan 1712. Tiap halaman: tombol 30 px/13, input/select 32 px/14, teks terkecil 13 px, lebar isi 768, tanpa gulir mendatar, tidak ada judul di dalam kartu.
- PNG `p11-2t2-sesudah-*.png` (120 berkas) dan `metrik-sesudah.json` di folder ini.

## Belum/Tidak dicek
- Tidak ada foto "sebelum" (pola t0 sudah menyimpan acuan; tab lama tidak difoto ulang).
- Tools waiting/in use hanya keadaan kosong (tidak ada cara aman membuat alat buatan agen di data uji); baris izin/env/uji hanya dicek lewat tes komponen dan tipe.
- Catalog Queued/Installed berisi (butuh impor repo lewat jaringan) dan Deleted skills tidak difoto; `ItemCard` hanya diuji vitest.
- Usulan skill dengan diff (`DiffView`) dan peringatan tidak difoto.
- Lebar <900 px dan Interface text size small/large tidak difoto.
- `Approve` dinonaktifkan sebelum isi ditinjau (perilaku lama): tampak pudar di foto.
