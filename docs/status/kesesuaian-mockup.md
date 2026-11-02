# Audit kesesuaian mockup: 14b.6, 14b.2, 14b.5

- Tanggal: 2026-11-02. Aturan baru: [rencana-14b.md](../design/rencana-14b.md) §3.2 butir 4a dan §3.2a.
- Cara: tangkapan aplikasi nyata (`test:ui-sweep -- --shots --widths 1280,720 --themes light,dark`, data `seed_ui_audit.py`) dibandingkan dengan tangkapan bagian [mockup-14b.html](../design/mockup-14b.html) (`sidebar`, `sidebar-kanal`, `explain`, `sources`, `side-chat`).
- Temuan alat (sudah diperbaiki di cabang ini): (1) tangkapan "light" sebelumnya **gelap**, karena UI memilih tema dari `localStorage["works.theme"]`, bukan dari tema Electron; sapuan `light` sebelum ini belum pernah benar-benar menguji tema terang. (2) Daftar Recents dimuat > 3 detik, jadi tangkapan menampilkan "No conversations yet." (3) Skenario `files-open` dan `--shots` dibuat stabil; opsi `--widths` dan `--themes` ditambahkan.

## Hasil per sub-fase

Keterangan: **Perbaiki** = selisih dari bagian yang sudah dikerjakan, masuk irisan perbaikan. **Fase X** = sengaja belum, dikerjakan di sub-fase itu. **Putusan** = butuh keputusan pemilik.

### 14b.6 Token, tipografi, kontrol
| Butir | Mockup | Aplikasi | Status |
|---|---|---|---|
| Warna, radius, kontras light/dark | token Works, radius 8/12/16 | sesuai di light dan dark (permukaan, kartu, bingkai, kontrol) | Sesuai |
| Font serif untuk jawaban | serif | jawaban masih sans; berkas font sudah ada | Fase 10a-3 |
| Bubble pengguna abu, tanpa pill "Works" | abu `surface-2`, tanpa pill | bubble biru, pill "Works" masih ada | Fase 10a-3 |
| Composer | kotak putih, pemilih model di kanan, tombol kirim hitam bulat panah-atas | kotak abu, ikon mikrofon, tombol kirim abu ikon pesawat | Fase 10a-1/10a-6 |
| Lencana status, switch, select | sesuai bentuk mockup | belum bisa dinilai (belum dipakai di layar yang dibandingkan) | Dinilai di 14b.4/14b.14 |

### 14b.2 Sidebar gabungan
| Butir | Mockup | Aplikasi | Status |
|---|---|---|---|
| Logo | lencana W biru + "Works" | teks "Works" saja | **Perbaiki** |
| Judul toolbar | judul percakapan ("Rencana rilis 1.3.0") | selalu "Chat" | **Perbaiki** (judul percakapan aktif; "Chat" hanya di landing) |
| Heading Recents dan filter kanal | "Recents", filter `All · Desktop · WhatsApp · Telegram · Email` | tanpa heading "Recents"; filter tak tampil karena seed hanya berisi kanal Desktop | **Perbaiki** (heading; seed memuat kanal lain agar bisa diverifikasi) |
| Grup kanal (ikon, hitungan, lipat) | grup Desktop/WhatsApp/Telegram/Email dengan ikon dan hitungan | tidak terlihat (hanya satu kanal di seed) | Belum terverifikasi; perbaiki seed |
| Starred | bagian "Starred" dengan ikon bintang di atas Recents | tidak ada di seed | Belum terverifikasi; perbaiki seed |
| Titik status | biru (generating), oranye (waiting), abu (unread) | titik biru kecil ada | Sesuai (verifikasi waiting setelah seed) |
| Rail 56 px | ikon W, +, cari, inbox (badge), knowledge, tasks, settings | belum dibandingkan | Periksa setelah seed |
| Ukuran dan kerapatan | sama | sama | Sesuai |

### 14b.5 Session rail, Explain, Sources
| Butir | Mockup | Aplikasi | Status |
|---|---|---|---|
| Letak tombol toggle rail | **terakhir** di bilah ikon (setelah Globe, Folder, Export, ⋯) | ikon pertama, sebelum ⋯ (mengikuti teks rencana 5c "ikon pertama") | **Putusan**: rencana dan mockup bertentangan |
| Bilah ikon Globe, Folder, Export | ada | belum ada (menunggu Fase terkait) | Fase terkait (bukan 14b.5) |
| Isi bawaan kartu | hanya Environment dan Background tasks (bila berjalan) yang terbuka; Context, Connectors, Changes, Files tertutup satu baris | semua kartu terbuka dan tinggi | **Perbaiki** |
| Susunan baris kartu | ikon di kiri, judul, ringkasan abu, chevron `›`/`⌄` di **kanan** | chevron di kiri, tanpa ikon | **Perbaiki** |
| Context | satu baris: label, persen, bar mini | bar dan tombol Compact selalu tampil | **Perbaiki** (Compact di dalam kartu terbuka) |
| Environment | model + penyedia, folder kerja, saklar Remote control | hanya Model dan Mode | **Putusan**: tambahkan folder kerja dan Remote control atau ubah mockup |
| Background tasks | judul + hitungan "1 running"; baris tugas dengan tombol berhenti kotak | sesuai bentuk, tanpa ikon status | **Perbaiki** (ikon status dan tombol berhenti ikon) |
| Sources | ikon lencana domain berwarna, tingkat "Official", subjudul "For latest answer" | tanpa lencana tingkat, tanpa subjudul, favicon kosong | **Perbaiki**; seed belum punya sumber web (tambahkan agar bisa diverifikasi) |
| Penanda Explain | frasa bergaris titik-titik + popover "Explain \| Copy" | ikon kecil di ujung paragraf (bohlam/bintang) tanpa garis; popover belum diperiksa | **Perbaiki**: penanda sebagai garis bawah putus-putus pada frasa |
| Rail overlay sempit | n/a (mockup tidak menunjukkan < 960) | overlay + scrim, kolom menyempit sesuai | Sesuai (usulan, bukan dari mockup) |
| Kolom tidak bergeser | kolom tetap | kolom diberi padding, tidak ada transform | Sesuai |

## Perbaikan yang dikerjakan (cabang ini, setelah putusan pemilik 2026-11-02)
Putusan: toggle Session rail tetap di posisi **pertama**; kartu Environment ditambah folder kerja dan saklar Remote control. Mockup diberi catatan putusan (belum semua iframe diubah).

| Irisan | Hasil |
|---|---|
| 1 Logo, Recents, judul | Lencana W biru di sidebar (expanded, rail, overlay); heading "Recents"; judul toolbar = judul percakapan aktif ("Chat" di landing/incognito). Filter kanal jadi pil satu baris yang bisa digulir. |
| 2 Kartu rail | `InspectorCard`: ikon kiri, ringkasan abu + chevron kanan, tertutup bawaan; Environment terbuka, Background tasks terbuka saat ada yang berjalan, Sources terbuka. Context: persen + bar mini di header, Compact di dalam. Connectors: "N active · M sign-in". Environment: Model, Mode, Folder (folder izin pertama + jumlah), saklar Remote control (nonaktif tanpa host name). |
| 3 Sources | Lencana tingkat (Official/Credible), subjudul "For latest answer", favicon cadangan huruf domain; chip sitasi tanpa kotak kosong bila favicon tak ada. |
| 4 Explain | Frasa jangkar bergaris bawah putus-putus lewat CSS Custom Highlight API (tanpa mengubah DOM jawaban); ikon penanda tetap sebagai pemicu popover (fokus keyboard). |
| 5 Seed | Percakapan berkanal (Telegram 2, WhatsApp 2, Email 1), Starred, dan jawaban berisi lima sumber web; skenario sapuan `mock-sources`; tes seed diperluas. |

### Putusan pemilik 2026-11-02 (putaran kedua) dan hasilnya
| Butir | Putusan | Hasil |
|---|---|---|
| Chip sitasi | pakai nomor | Selesai: nomor kotak kecil; nama domain tetap di `title`/`aria-label` |
| Penanda Explain | ikon kecil di ujung blok tetap ada (fokus keyboard) | Selesai (tanpa perubahan kode) |
| Bilah ikon | tambah Globe, Folder, Export, dan Terminal | Selesai: urutan Session rail, Globe, Folder, Terminal, Export, ⋯ |

Perilaku pintasan:
- **Globe** (`POST /api/browser/show`): menjalankan browser Works bila belum jalan, lalu mengaktifkan satu tab lewat CDP lokal (tab kosong bila tidak ada). Mode `personal` dan browser mati ditolak dengan toast yang menunjuk ke Settings › Browser & vault.
- **Folder** dan **Terminal** (hanya Electron): IPC tanpa argumen; folder = folder izin pertama menurut backend yang masih ada di disk; PowerShell dibuka lewat argv tetap (`cmd /c start "" powershell.exe -NoExit`) dengan `cwd` folder itu. Tanpa folder izin: toast petunjuk.
- **Export**: dialog format yang sama dengan menu Recents, untuk percakapan aktif (disembunyikan di landing dan incognito).

### Penyimpangan yang tersisa
- Tidak ada selisih terbuka terhadap mockup untuk 14b.2/14b.5; yang belum sesuai milik fase lain (lihat tabel di atas: serif, bubble, composer di Fase 10a).
- Uji manual Electron untuk Folder dan Terminal belum dijalankan (hanya uji unit modul `env-shortcuts.mjs`).
