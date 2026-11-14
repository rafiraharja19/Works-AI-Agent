# 11.2e Settings General + Models + Safety: laporan

Branch `fase-14b-p11-2e-settings-general-models-safety`. Acuan foto 3; fondasi `PaneHeading`/`PaneCard`/`Row`/`FormRow` dari 11.2d ([laporan](../p11-2d/laporan.md)). Perilaku tidak diubah.

## Per pane
| Pane | Berkas | Perubahan | PNG (`p11-2d-11-2e-<tema>-<pane>-<lebar>[-bawah].png`) |
|---|---|---|---|
| Notifications | notifications-section | `PaneGroup` buatan sendiri (latar `bg-card`) diganti `PaneCard`; meredup bila saklar mati tetap | notifications |
| Personal | personal-section | `Card`+`Field` diganti `PaneHeading`+`PaneCard`; textarea di `FormRow` (P3); aksi Simpan/Discard dan History jadi baris | personal |
| Personal › Learning | learning-card | Subjudul 14/600 ("Learned recently", "Waiting for you") jadi `PaneCard` bertajuk; level, batas harian, "Calls per day" jadi `Row`; checkbox tetap | personal (bawah) |
| Personal › Remembers | remembers-card | garis 0,5 px, padding baris 9 px | personal |
| Data › Memory upkeep | memory-upkeep-card | `Card` diganti `PaneCard`; saklar+hitungan dan "Last run" jadi `Row`; "Possible duplicates" kartu sendiri | (pane Data milik 11.2f, tidak difoto) |
| Models | providers-section | `PaneCard` lokal (`border-hairline`) dibuang, pakai kit; form provider/model: `Field` jadi `FormRow` (kolom penuh), `Enabled` jadi `Row`+`Switch`; jarak antarkartu `gap-3` | models |
| API keys | keys-section | `Card` jadi `PaneCard`; input kunci selebar baris, tombol di bawahnya; "Add another key" kartu sendiri dengan `FormRow` | models (bawah) |
| Usage | usage-section | semua `Card` jadi `PaneCard`; `Stat` tanpa latar abu (`bg-surface`); tabel di dalam kartu | usage |
| Approvals | approvals-section | tiga `Card` jadi `PaneCard`; timeout, Smart approval, session approvals jadi `Row`; form aturan: segmented di `Row`, pola/catatan di `FormRow` | approvals |
| Access | access-section | Allowed folders, Outside, MCP servers pakai `PaneCard` penuh; form folder `FormRow`+`Row`; garis 0,5 px | access |
| Project instructions | project-instructions-card | `Card` jadi `PaneCard`; "Add to the prompt" jadi `Row`+`Switch` | access |

## Perubahan di luar daftar
- `kit.tsx` `PaneCard`: header kini `<header><h2>title</h2><small>· note</small>…`. Dulu note ada di dalam `h2` sehingga nama heading menjadi "Providers · 2 connected" dan dua tes yang sudah ada (`settings-panes`, `providers-keys`) tidak bisa lolos bersamaan. Visual identik.
- Tes Electron `p11-2d-kartu-interaksi.mjs`: panah `P112D_PANES` (bawaan 7 pane), cek "tak ada kartu berlatar surface", PNG digulir ke bawah.

## Uji
- `tsc --noEmit` bersih; `vitest run` penuh 177 berkas, 1342 tes, 0 gagal (tidak ada assert diubah).
- Electron nyata (data seed sementara) 7 pane × terang/gelap × 1280/1712: 84/84 OK (tak ada kartu radius 0, tak ada kartu berlatar surface, segmented tak terpotong). 56 PNG di folder ini.
- `test:ui-sweep --scope kontrol-seragam` (apps/desktop): 0 kegagalan baru.

## Catatan / pertanyaan untuk main chat
- `McpForm` (diekspor, dipakai juga `developer-section`) dan `McpEnvEditor` masih memakai `Field` (label 14 semibold, bingkai sendiri): tidak disentuh karena dipakai pane Developer (11.2f). Perlu keputusan: migrasi bersama 11.2f.
- Deskripsi tidak dikarang. Baris "Last run" (memory upkeep) dan "Daily limit" (learning) memakai teks yang sudah ada sebagai deskripsi.
- Checkbox "No daily limit" dipertahankan (tes dan aturan gerbang kontrol); foto 3 memakai Switch, bila ingin Switch perlu keputusan.
- Pane Data tidak difoto di sini (milik 11.2f).
