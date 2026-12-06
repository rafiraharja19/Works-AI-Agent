# Keputusan 3c untuk ditinjau pemilik
- Status: selesai (ditutup batch hygiene 2026-12-06)

Alur: [rencana-3c-jalur.md](../design/rencana-3c-jalur.md). Sesi menambah baris di sini setiap memilih opsi rekomendasi tanpa bertanya. Pemilik meninjau saat revisi akhir.

| Sub-fase | PR | Keputusan yang diambil | Opsi lain | Tangkapan layar | Tinjauan pemilik |
|---|---|---|---|---|---|
| L5.5 | 601 | "Send to main chat" di jendela OS mengembalikan tab ke panel dan memfokuskan jendela utama (tanpa mengisi composer main chat); serah-terima isi tab lewat localStorage, IPC L1.6 tidak diubah | Teruskan teks ke composer main chat (butuh `routes/chat.tsx`, jalur C) | `docs/status/uji-14b-l/l5-5/l5-5-light-jendela-terkirim.png` | |
| L6.2 | 602 | Banner offline (kartu merah mockup) tampil di atas sapaan landing, karena landing tanpa dock; di percakapan tetap strip dock. Percakapan kosong tetap memakai landing, tanpa teks EmptyState baru. | Tanpa banner di landing; banner global di root route | docs/status/uji-14b-l/l6-2/l6-2-light-4-banner-offline.png, l6-2-dark-4-banner-offline.png | |
| L3.7b | 599 | Filter tidak dibuat di Webhooks/Tool hooks: butuh teks kategori baru; hanya kolom cari. | Filter "Event" (Tool hooks), "Last result" (Webhooks) | `docs/status/uji-14b-l/l3-7b/` | |
| L3.14 | 604 | Navigasi antarkartu = tombol judul kartu yang ada, tanpa kartu terlipat; `aria-label` baru "On this pane"; Developer ditunda ke L4.5 (berkasnya jalur B); lencana Read only netral. | Kartu terlipat; daftar isi di kolom samping; ikut Developer sekarang | `docs/status/uji-14b-l/l3-14/` | |
| L4.4a | 603 | Antrean persetujuan (skill/tool/plugin) + form Install tetap di tab Installed sampai L4.4b memindahkannya ke Waiting | Tab Waiting diisi sekarang (di luar cakupan 4a) | `uji-14b-l/l4-4a/l4-4a-{light,dark}-installed.png` | |
| L4.4a | 603 | Cara masuk halaman = segmen "Skills & tools" di toolbar Knowledge (sesuai mockup); sidebar tidak diubah | Entri sidebar sendiri | `uji-14b-l/l4-4a/l4-4a-{light,dark}-tautan-knowledge-skills.png` | |
| L4.4a | 603 | `ListToolbar` (cari) dipakai; `ToolList` tidak (berbasis pilihan, tak cocok untuk daftar terpasang) | Memaksa ToolList dengan mode baca-saja | — | |

## Rincian per sub-fase (berkas sendiri)

| Sub-fase | PR | Rincian | Inti keputusan |
|---|---|---|---|
| L3.9 dialog Configure MCP | 606 | [l3-9.md](keputusan-3c/l3-9.md) | Gear tetap membuka rincian; dialog dari tombol baru "Configure variables" (hanya bila server punya env); nilai tersimpan terenkripsi |
| L3.10 daftar kunci | 612 | [l3-10.md](keputusan-3c/l3-10.md) | ".env" disembunyikan di mode biasa ("Set outside the app"); menu ⋯ Replace/Test/Remove; Replace di baris |
| L3.12 pembuat aturan izin | 616 | [l3-12.md](keputusan-3c/l3-12.md) | Allow dibuat sempit (penyambung shell ditolak, batas folder, tanpa `..`); regex mentah hanya di Developer mode; Ask + pratinjau 50 perintah ditunda (butuh backend) |
| L3.13a simpan otomatis (Access, job, impor) | 619 | [l3-13a.md](keputusan-3c/l3-13a.md) | Izin folder TIDAK disimpan otomatis (tetap tombol "Allow folder"); folder job tetap Review + Approve |
| L3.13b simpan otomatis (Plugins, Skills, Developer) | 615 | [l3-13b.md](keputusan-3c/l3-13b.md) | `PathPicker` dapat prop `onCommit`; Manifest folder simpan otomatis, tombol "Save folder" dihapus |
| L3.15b Export PDF | 608 | [l3-15b.md](keputusan-3c/l3-15b.md) | `printToPDF` di jendela tersembunyi tanpa JS/jaringan; IPC `export:pdf`; opsi PDF hanya di desktop; hook uji `WORKS_TEST_PDF_PATH` |
| L3.5 ToolList | 611 | [l3-5.md](keputusan-3c/l3-5.md) | Mode `readOnly`; tool terkunci tidak ditampilkan di ToolList; Withdraw per baris dihapus (duplikat) |
| L3.7c cari Tasks | 617 | [l3-7c.md](keputusan-3c/l3-7c.md) | `ListToolbar` bila > 10 baris; akar lambat `side-chat-window.test.tsx` (PR 601) diperbaiki di 608, timeout dikembalikan ke bawaan |
| L4.4b Catalog/Waiting/Sources | 605 | [l4-4b.md](keputusan-3c/l4-4b.md) | Antrean + form Install pindah ke Waiting; Sources tanpa daftar sumber baru; hitungan di label tab ditunda |
| L4.5 MCP satu tempat | 609 | [l4-5.md](keputusan-3c/l4-5.md) | Satu tempat = Access › MCP servers; tombol "Add MCP server" di kartu Tools dihapus, tanpa tautan pengganti |
| L4.6 Knowledge | 618 | [l4-6.md](keputusan-3c/l4-6.md) | Tab Search dihapus (`/knowledge?tab=search` jatuh ke Memory); Skills & tools tetap rute sendiri |
| L4.7b editor workflow + audit | 613 | [l4-7b.md](keputusan-3c/l4-7b.md) | `ReorderList`; hanya tipe langkah Agent step + Ask me first (Tool/Skill/Send to butuh backend); audit jadi daftar bidang |
| L4.8 Catalog ringkas | 620 | [l4-8.md](keputusan-3c/l4-8.md) | Baris 34 px + detail lewat klik; filter Kind/Status/Windows/Source; 30 baris + "Show more" |
| L5.2b pulihkan subagen/tugas/goal | 614 | [l5-2b.md](keputusan-3c/l5-2b.md) | **Migrasi 0074**: 3 kolom nullable `message_id` (tambah kolom saja, tanpa backfill); id pesan pengguna giliran itu |
| L5.7 buka berkas dari kartu Output | 607 | [l5-7.md](keputusan-3c/l5-7.md) | IPC `desktop:open-file`: jalur nyata harus di root yang diambil proses utama dari backend; daftar putih jenis berkas; tombol "Open" baru |
| L7.3 virtualisasi thread | 610 | [l7-3.md](keputusan-3c/l7-3.md) | `IntersectionObserver` tanpa pustaka baru, hanya thread > 40 pesan; DOM 14.099 → 1.073 node (300 pesan) |
| L7.2 sapuan motion | 621 | [l7-2.md](keputusan-3c/l7-2.md) | Perbaikan di token `@theme` (transisi bawaan, `animate-pulse` 1,2 dtk); reduced motion menghentikan animasi tak berhingga |

## Perlu perhatian khusus saat revisi
- **Keamanan:** L3.9 (penyimpanan nilai env MCP), L3.10 (tampilan kunci API), L3.12 (Allow sempit, pemisah jalur Windows gagal aman), L3.13a (izin folder tidak otomatis), L5.7 (IPC buka berkas + daftar putih), L3.15b (IPC PDF).
- **Skema:** migrasi 0074 (L5.2b), tambah kolom saja.
- **Ditunda karena butuh backend:** aturan Ask + pratinjau perintah (L3.12), tipe langkah Tool/Skill/Send to (L4.7b), daftar sumber ala mockup (L4.4b), jalur asli berkas di artifact (L5.7).
- **Teks UI baru di luar mockup:** tercantum di tiap berkas rincian (L3.7c, L3.9, L3.10, L3.12, L3.13a, L3.15b, L4.7b, L4.8, L5.7).
- **Tes:** timeout yang dinaikkan di PR 601 sudah dikembalikan (PR 608); tidak ada tes yang dilonggarkan tersisa.

## Tinjauan pemilik 2026-11-16
Revisi R1–R6 dan daftar yang ditunda: [rencana-revisi-3c.md](../design/rencana-revisi-3c.md). Keputusan lain disetujui apa adanya.
