# Rencana: sidebar yang bisa diatur (36.11a–36.11d)

Status: **disetujui pemilik 2026-12-24**; belum ada kode. Mockup: [mockup-sidebar-kustom.html](mockup-sidebar-kustom.html).

## 1. Hasil audit

**Works (`origin/main` @ `6d5ed7cd`, `components/app-sidebar.tsx`)**

| Hal | Sekarang |
|---|---|
| Lebar | Tepi bisa ditarik, 190–360 px, bawaan 245 px; klik ganda mengembalikan bawaan |
| Bentuk | Penuh, ikon saja, atau tersembunyi |
| Isi dan urutan | **Tertulis tetap di kode.** Tidak ada yang bisa disembunyikan atau dipindah |
| Teams | Bisa dilipat dan disematkan; tinggi dibatasi 420 px; tanpa pilihan urutan atau saringan |
| Recents | Bisa dilipat; grup tanggal, Starred, dan saringan kanal selalu tampil |
| Settings | Tidak ada halaman untuk sidebar |

- Halaman Skills & tools tidak punya pintasan atau menu lain. Bila barisnya disembunyikan tanpa pengganti, halaman itu tidak bisa dibuka dari layar utama.
- Komentar di `lib/app-shell.tsx` masih menyebut `Ctrl+\` untuk sidebar, padahal pintasannya `Ctrl+B` dan `Ctrl+\` membagi tab. Dirapikan di 36.11a.
- Inbox menampung permintaan izin, sehingga tidak boleh hilang saat ada yang menunggu.

**PLAN:** 36.3 menyebut "sidebar nav" di Appearance tanpa rincian. Tidak ada irisan lain untuk ini. Pengelompokan Recents per folder atau agen sudah ada di 38.2g.

**Orca** (`stablyai/orca` @ `edb9aa17`, dibaca, tidak dijalankan):

| Fitur | Berkas |
|---|---|
| Tampilkan atau sembunyikan Projects, Bots, Threads; satu bagian harus selalu tampil | `sidebar-section-controls.ts` |
| Urutan bagian dengan menyeret | `shared/sidebar-section-order.ts` |
| Tombol yang bisa disembunyikan; klik kanan "Hide from sidebar" dan "Customize sidebar" | `SidebarNav.tsx`, `SidebarSectionMenus.tsx` |
| Urutan bot (Manual, Agent Activity, Recent, Name) dan saringan | `shared/bots/bot-sidebar-view.ts` |
| Rincian baris Threads (ikon, proyek, waktu) | `ThreadDisplayMenu.tsx` |
| Warna latar sidebar | `LeftSidebarAppearanceSetting.tsx` |

## 2. Keputusan pemilik (2026-12-24)

| # | Keputusan |
|---|---|
| SB-1 | Halaman baru **Settings › Sidebar** di grup General, setelah Appearance, dengan pratinjau langsung karena Settings menutupi sidebar asli |
| SB-2 | Halaman, Teams, dan Recents berada dalam **satu daftar urutan**. Tombol bawah (Usage, Resources) punya urutan sendiri |
| SB-3 | New chat dan Settings selalu tampil |
| SB-4 | Tiga pilihan tampil: Show, **Only when waiting** (Inbox, Memory, Skills & tools), dan Hide. Inbox tidak punya Hide |
| SB-5 | Bila ada yang tersembunyi, tombol **More** muncul di kaki sidebar dan memuat semuanya |
| SB-6 | Ukuran: bentuk, lebar, tinggi baris (28, 34, 40 px), dan angka penanda. Ukuran teks tetap mengikuti zoom 36.0d |
| SB-6b | **Logo Works bisa dihilangkan** (permintaan pemilik). Barisnya ikut hilang; tombol Collapse sidebar pindah ke kanan item pertama. Dalam bentuk ikon, tombol Expand tetap paling atas |
| SB-7 | Teams: urutan (My order, Needs you first, Latest activity, Name), pesan terakhir, dan sembunyikan Team yang sepi. Boss tetap pertama di Team-nya |
| SB-8 | Recents: grup tanggal atau tanpa grup, jumlah chat, Starred, dan saringan kanal. Grup per folder dan agen ditambahkan oleh 38.2g di tempat yang sama |
| SB-9 | Empat titik awal: Default, Chat focus, Teams first, Compact |
| SB-10 | Dari sidebar langsung: klik kanan (Move up, Move down, Hide, Customize) dan menyeret |
| SB-11 | Menyembunyikan, memilih titik awal, dan Reset bisa diurungkan |
| SB-12 | Disimpan per perangkat, seperti lebar sidebar sekarang. HP lewat web remote punya susunannya sendiri |
| SB-13 | Kartu di halaman ini mengikuti K1 (`works-design.md` §4.1): garis antar isian menjorok 20 px dan tidak menyentuh tepi kartu |
| SB-14 | (2026-12-26) Angka Inbox **tetap mengikuti "Show counts"** seperti mockup (temuan audit F1 ditutup) |
| SB-15 | (2026-12-26) Bila ada item yang disembunyikan (⋯ tampil), **Usage** dan **Resources** berada di dalam menu ⋯, bukan tombol kaki. Logo yang disembunyikan tidak dihitung. Bila tidak ada, kaki sidebar tetap Settings + tombol Resources. Urutan menu: item tersembunyi, pemisah, Usage, Resources, pemisah, Customize sidebar…. Panel Resources dijangkarkan ke ⋯ dan fokus kembali ke ⋯; titik peringatan memori pindah ke ⋯ dan baris Resources. Usage membuka Settings › Usage & budget (panel Usage di 37.9f). Web remote tanpa Resources. Menggantikan bagian "tombol bawah" di SB-2 untuk keadaan ini |
| SB-16 | (2026-12-26) Perbaikan audit: chat yang menunggu izin tidak pernah dibuang batas 5/20; Undo di Settings hanya memulihkan yang diubah aksi itu; memunculkan bagian dari ⋯ memberi toast dengan Undo; urutan sesudah diseret diumumkan ke pembaca layar |

**Tidak diusulkan:** warna latar sidebar (kontras teks sulit dijamin) dan sidebar di kanan (bertabrakan dengan Session rail dan tombol jendela).

## 3. Aturan penyimpanan

- Satu kunci `works.sidebarLayout` berisi versi, urutan, dan pilihan. Lebar dan bentuk tetap memakai kunci lama, jadi pilihan pengguna sekarang tidak hilang.
- Data rusak atau id tak dikenal diabaikan. Item baru dari rilis berikutnya masuk di posisi bawaannya, dan tidak pernah tersembunyi diam-diam.
- Jendela lain ikut berubah lewat peristiwa `storage`, sama seperti lebar sekarang.

## 4. Irisan

Urutan: `36.11a → 36.11b → 36.11c → 36.11d`. Tidak bersamaan dengan 36.0h, 36.10c, atau 37.9f, karena semuanya mengubah sidebar.

| Irisan | Isi | Selesai bila |
|---|---|---|
| 36.11a | **Dasar.** Daftar item tunggal, penyimpanan, `app-sidebar.tsx` menggambar dari daftar itu, tombol More | Tanpa pengaturan, tampilan sama persis dengan sekarang; data rusak kembali ke bawaan |
| 36.11b | **Settings › Sidebar** dengan pratinjau, titik awal, urutan, ukuran, dan Reset | Sesuai mockup; gelap, terang, 1280 dan 720 px; bisa dipakai penuh dengan keyboard |
| 36.11c | **Pilihan Teams dan Recents**, klik kanan, dan menyeret di sidebar | Sesuai mockup |
| 36.11d | **Audit** | Semua halaman tetap bisa dibuka pada setiap kombinasi; permintaan izin selalu terlihat |

- "Sidebar nav" di 36.3 pindah ke sini.
- 37.9f dan 36.10c mendaftarkan tombolnya ke daftar item 36.11a bila irisan itu sudah ada.

## 5. Risiko dan yang belum terverifikasi

1. Batas tinggi Teams 420 px perlu diganti. Bila Teams dan Recents bisa berada di mana saja, area gulirnya harus satu; pengaruhnya pada daftar panjang belum diuji.
2. Pencarian Settings membaca label langsung dari kode panel. Label di daftar urutan dibuat dari data, jadi perlu dipastikan ikut ditemukan.
3. Baris logo juga menjadi area untuk menggeser jendela. Tanpa baris itu, jendela digeser dari area kosong bilah tab; perlu diuji di Electron.
4. Checklist set up awal (36.6) juga tampil di sidebar. Letaknya tetap di atas kaki sidebar dan tidak ikut daftar urutan.

## 6. Verifikasi

- **Mockup:** uji interaksi jsdom 59 lulus, 0 gagal; kontras teks minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.
- **Kode (oleh worker):** Vitest untuk penyimpanan, urutan, dan More; Electron gelap dan terang, 1280 dan 720 px, bentuk penuh dan ikon.
