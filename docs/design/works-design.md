# Works Design: acuan desain UI Works

> **Status: DRAF, menunggu pemilik (2026-11-24).** Disusun dari dua mockup yang sudah disetujui: `mockup-14b.html` (19 seksi, rilis 1.10.0) dan `mockup-fase-22.html` (Fase 22, Models & keys ringkas, katalog unduh, dashboard gaya, kanal). Setelah disetujui, dokumen ini menjadi acuan pertama untuk semua UI dan mockup Works berikutnya.

## 0. Kedudukan

| Urutan | Sumber | Dipakai untuk |
|---|---|---|
| 1 | **Dokumen ini** | Token, skala, komponen, pola, teks, aturan mockup |
| 2 | Mockup yang disetujui pemilik untuk irisan itu | Tata letak dan isi layar tertentu |
| 3 | `apple-design.md` | Hal yang tidak diatur di sini: menu dan keyboard OS, aksesibilitas rinci, tautan HIG |

Bila dokumen ini dan `apple-design.md` berbeda, dokumen ini yang dipakai. Penyimpangan dari Apple yang disengaja dicatat di §14.

## 1. Prinsip (dipetakan dari pola kedua mockup)

1. **Alat yang tenang.** Permukaan abu-abu terkelompok, kartu putih datar di atasnya, garis rambut 0,5 px. Bayangan hanya untuk benda yang melayang.
2. **Satu primary per permukaan.** Satu tombol biru per pane, sheet, atau dialog. Sisanya secondary atau plain.
3. **Paling banyak dua tombol per baris.** Aksi utama baris + menu ⋯. Aksi jarang dan berbahaya masuk ⋯.
4. **Ungkap bertahap.** Yang jarang dipakai terlipat: "Advanced", accordion satu terbuka, grup terlipat dengan hitungan, "Show all N".
5. **Keputusan bernomor.** Kartu izin dan pertanyaan memakai baris bernomor (kbd 1, 2, 3) yang bisa dipilih dengan keyboard.
6. **Tiga suara huruf.** Inter untuk antarmuka, Source Serif 4 untuk jawaban agent, JetBrains Mono untuk id, path, perintah, dan kunci.
7. **Keadaan jujur.** Setiap komponen punya keadaan kosong, memuat, gagal, nonaktif, dan selesai yang digambar, bukan hanya keadaan bahagia.
8. **Kalimat awam dulu, teknis di belakang.** Kalimat satu baris yang menjelaskan akibat; rincian teknis di "Advanced" atau panel terbuka.

## 2. Warna

Nilai sama di kedua mockup (14b memakai nama `--surface-*`, 22 memakai `--bg`/`--surface`). Kolom terakhir = nama di `apps/ui/src/styles.css`.

| Peran | Terang | Gelap | 14b | 22 | Aplikasi |
|---|---|---|---|---|---|
| Kartu, sheet, kolom chat | `#ffffff` | `#1c1c1e` | `--surface-2` | `--bg` | `--card`, `--color-card` |
| Latar pane terkelompok | `#f2f2f7` | `#2c2c2e` | `--surface-1` | `--surface` | `--color-grouped` |
| Latar dalam, trek, kepala grup hover | `#e5e5ea` | `#3a3a3c` | `--surface-0` | `--surface-2` | `--bg-elev-2` |
| Teks utama | `#000` | `#fff` | `--text-primary` | `--fg` | `--color-foreground` |
| Teks kedua | `rgba(60,60,67,.75)` | `rgba(235,235,245,.6)` | `--text-secondary` | `--muted` | `--color-muted-foreground` |
| Garis | `rgba(60,60,67,.29)` | `rgba(84,84,88,.6)` | `--border` | `--border` | `--border` |
| Garis kontrol | `rgba(60,60,67,.4)` | `rgba(84,84,88,.9)` | `--border-strong` | `--border-strong` | `--border-strong` |
| Garis input | `#8e8e93` | `#8e8e93` | `--border-stronger` | `--border-emphasis` | `--border-emphasis` |
| Aksen (fokus, switch) | `#007aff` | `#0a84ff` | `--border-accent` | `--accent` | `--accent` |
| Isi tombol primary | `#0066d6` | `#0066d6` | `--fill-accent` | `--primary` | `--color-primary` |
| Tautan, teks aksen | `#0062cc` | `#4da3ff` | `--text-accent` | `--link` | `--accent-link` |
| Latar aksen lembut | `rgba(0,122,255,.12)` | `rgba(10,132,255,.18–.2)` | `--bg-accent` | `--bg-accent` | `--color-info-bg` |
| Bahaya teks / latar / garis | `#bc1b11` / `rgba(215,0,21,.12)` / `#d70015` | `#ff7a72` / `rgba(255,69,58,.18–.2)` / `#ff453a` | `--*-danger` | `--danger-text`, `--bg-danger`, `--danger` | `--color-destructive*` |
| Berhasil | `#187034` / `rgba(52,199,89,.16)` / `#34c759` | `#30d158` / `rgba(48,209,88,.16–.18)` | `--*-success` | `--success-*` | status success |
| Peringatan | `#a84b00` / `rgba(255,149,0,.16)` / `#ff9500` | `#ff9f0a` / `rgba(255,159,10,.16–.2)` | `--*-warning` | `--warning-*` | status warning |
| Scrim | `rgba(0,0,0,.4)` | `rgba(0,0,0,.6)` | — | `--overlay` | `--color-scrim` |

Aturan:
- Warna status selalu tiga serangkai: teks gelap di atas latar lembut, garis atau titik dengan warna penuh. Teks status tidak pernah memakai warna penuh di atas putih.
- Tema gelap lewat `data-theme` dan `prefers-color-scheme`, keduanya didukung. Tidak ada warna yang hanya didefinisikan di blok gelap.
- Gelap: nilai latar lembut dinaikkan sedikit (.18–.2) agar terbaca; seragamkan ke **.18** di aplikasi.

## 3. Tipografi

| Token | Ukuran / tinggi baris / tebal | Dipakai untuk |
|---|---|---|
| `meta` | 11 px / 1.35 / 400 | Label seksi nav, kepala grup daftar, badge, lencana kecil |
| `hint` | 12 px / 1.45 / 400 | Teks kedua baris, hint, hitungan, "N of M", catatan kartu |
| `control` | 13 px / 1.45 / 400 | Isi baris, tombol, menu, chip, input, segmented |
| `base` | 14 px / 1.45–1.5 / 400 | Teks dasar halaman, bubble pengguna, popover |
| `title` | 15 px / 1.35 / 600 | Judul kartu, judul sheet, judul kartu pertanyaan (500) |
| `voice` | 16 px serif / 1.65 / 400 | Jawaban agent di chat |
| `section` | 17 px / 1.35 / 600 | Judul bagian di dalam pane (mis. "Popular MCPs") |
| `pane` | 20 px / 1.3 / 600 | Judul pane Settings, judul halaman |
| `display` | 26 px / 1.25 / 600 | Halaman induk (landing, judul mockup) |
| `mono` | 12 px | id model, path, perintah, kunci tersamar "…abcd" |

Tebal hanya 400, 500, 600. Tidak ada huruf kapital semua; tidak ada letter-spacing kecuali label meta (.04em bila perlu).

## 4. Spasi, ukuran, radius, garis, bayangan

**Spasi** (paling sering di kedua mockup): 2, 4, 6, **8**, 10, 12, 14, 16, 24 px. Jarak antar kartu dalam pane 12 px; antar seksi halaman 24–40 px.

| Ukuran | Nilai |
|---|---|
| Baris daftar | `padding 9px 14px`, `min-height 44px` |
| Kepala kartu | `padding 10px 14px` |
| Kepala grup | `padding 7px 14px`, latar `surface`, teks 13 tebal + hitungan 12 |
| Tombol | `padding 5–6px 12px`, tinggi 28–32 px |
| Input | `padding 6px 10px`, tinggi 32–36 px |
| Target sentuh dan klik minimum | 28 px (desktop), 44 px untuk baris |
| Kolom pane Settings | `max-width 600px` (900 px untuk grid kartu) |
| Kolom chat | `--chat-column-width` (± 680 px) |
| Nav Settings | 220 px |

**Radius:** 4 (kode inline), 6 (item menu, tombol dalam segmented), **8** (kontrol, callout, input), 10 (kotak ikon 40 px), **12** (kartu, sheet, dialog, popover), 16 (composer di 14b), 20 (composer pill di 22), 999 (badge, chip, switch). Bingkai ponsel 28 hanya di mockup.

**Garis:** semua garis 0,5 px. `border` untuk pemisah, `border-strong` untuk kontrol, `border-emphasis` untuk input.

**Bayangan:** kartu datar tanpa bayangan. Benda melayang (menu, popover, sheet, dialog, toast, panel `/`): `0 8px 28px rgba(0,0,0,.18)` terang, `.5` gelap. Segmented aktif: `0 1px 2px rgba(0,0,0,.15)`.

**Lapisan (z-index):** isi 0 · dock composer 2 · menu dan popover 3 · scrim + sheet/dialog 4 · bar atas lengket 5–6.

## 5. Gerak

- Tekan: `transform: scale(.98)`.
- Durasi: 150 ms untuk transform dan opacity, 250 ms untuk buka-tutup tinggi (accordion, panel).
- Kurva: `cubic-bezier(.2,0,0,1)` (`--ease-standard`).
- Spinner 14 px, 0,8–1 s linear. Denyut status 1,2 s.
- `prefers-reduced-motion: reduce` mematikan semua animasi dan transisi.

## 6. Ikon

- Aplikasi memakai **lucide-react**; mockup 14b memakai Tabler sebagai pengganti visual yang setara. Mockup baru boleh memakai Tabler atau glif, tetapi nama ikon di spesifikasi irisan harus nama lucide.
- Ukuran 16 px di baris dan tombol, 14 px di chip dan badge, 18–20 px di nav.
- Ikon tanpa teks wajib `aria-label`. Chevron: ▸ terlipat, ▾ terbuka; ⋯ untuk menu baris.
- Logo pihak ketiga hanya bila sumber dan izinnya tercatat di `docs/PROVENANCE.md`; selain itu kotak monogram 40 px radius 10 (KB-5).

## 7. Tata letak

- **Jendela:** sidebar (riwayat, Inbox, Knowledge, Tasks, Settings) · kolom chat · Session rail melayang di kanan. Side chat bertab dari kanan (menciut bila kolom < 860 px).
- **Settings:** nav 220 px berkelompok (General, Models, Safety, Work, Devices) + pane `surface` dengan judul 20 px, kalimat pembuka 13 px, lalu kartu.
- **Pane panjang:** segmented control di puncak pane membagi isi; satu segmen tampil sekaligus.
- **Lebar uji:** 720, 1280, 1920. Di bawah 760 px nav menjadi strip mendatar di atas. Grid kartu 5 kolom jatuh ke 3 di bawah 900 px.
- **Chat:** bubble pengguna kanan (latar `surface`, radius 16), jawaban serif tanpa bubble, baris aktivitas 13 px abu-abu di antaranya, dock di bawah (chip, strip, composer).

## 8. Komponen

Setiap komponen mencantumkan keadaan yang wajib digambar di mockup.

| Komponen | Bentuk | Keadaan wajib |
|---|---|---|
| Button | secondary (garis kontrol, latar kartu) bawaan; `primary` isi biru, satu per permukaan; `plain` teks tautan; `danger` teks merah | biasa, hover, fokus, tekan, nonaktif (opacity .4), sibuk ("Checking…") |
| Icon button ⋯ | tombol secondary berisi ⋯, `aria-haspopup="menu"` | tertutup, menu terbuka |
| Badge | pil 11 px: netral, good, warn, bad, info | — |
| Status dot | titik 8 px + teks 13 px | ok, peringatan, gagal, nonaktif |
| Switch | 38×22, aksen saat nyala | nyala, mati, nonaktif |
| Segmented control | trek `surface-2`, tombol aktif latar kartu + bayangan tipis + 600; varian `fill` lebar penuh | tiap nilai terpilih |
| Input / Textarea / Select | garis `border-emphasis`, radius 8 | kosong + placeholder, terisi, galat inline, nonaktif |
| Card | kepala (judul 15 + catatan 12 + aksi kanan) lalu baris dipisah garis rambut; `pnote` 12 px di kaki | isi, kosong (`empty` 28 px tengah) |
| Row | label + sub 12 px + kanan (badge, nilai, ≤ 2 tombol) | biasa, galat (sub merah), nonaktif |
| Group head | tombol lebar penuh, chevron, nama tebal, hitungan | terlipat, terbuka, saat cari (terbuka otomatis, tidak bisa ditutup) |
| Accordion row | kepala tombol `aria-expanded`, detail di bawahnya; satu terbuka sekaligus | tertutup, terbuka |
| Show all N | baris tombol di kaki grup | lebih sedikit, semua |
| Callout | radius 8, latar status lembut, teks status; bisa berisi tombol di kanan | info, warn, bad |
| Progress bar | trek 6 px `surface-2`, isi aksen, `role="progressbar"` + nilai; teks 12 px "42% · 8.0 of 19 GB · 24 MB/s · about 8 min left" | berjalan, gagal, selesai |
| Spinner | 14 px, `role="status"` + label | — |
| Empty state | teks 13 px tengah + aksi plain | kosong, hasil cari kosong ("No … matches “q”. Clear search") |
| Menu | popover radius 12, item 13 px, item bahaya merah dengan "…" | — |
| Sheet | lebar ≤ 520, kepala (judul + "Step N of M · …"), isi gulir, kaki (Back / spacer / Cancel / primary) | tiap langkah, galat, sibuk |
| ConfirmDialog | `alertdialog`, lebar ≤ 400, fokus bawaan Cancel, primary di kanan; disabled + callout bila tidak boleh | biasa, tidak boleh |
| Kartu pertanyaan / izin | radius 12, kepala (judul 15/500 + kalimat 13), blok kode bila ada, baris opsi bernomor (`kbd` 20 px); opsi bisa membuka panel di dalam kartu | menunggu, panel terbuka, dijawab (ciut jadi baris aktivitas), kedaluwarsa, dibatalkan |
| Activity stream | baris 13 px abu-abu berlabel kalimat kerja, kartu Shell/Edit/MCP/galat, kaki "Changed N files" | selesai, berjalan, menunggu izin, dihentikan, menyambung ulang |
| Composer | radius 16–20, garis kontrol, + kiri bawah, kirim 32 px; dock di atasnya (chip, strip peringatan) | kosong, mengetik, berjalan (Steer), panel `/` terbuka, pil perintah |
| Chip | pil garis kontrol 12 px; `on` latar aksen lembut | mati, nyala, terbuka |
| Toast | kartu melayang 330 px, judul tebal + kalimat kecil | — |
| Pesan kanal | bubble ponsel (saya biru, bot `surface`), tombol inline Telegram, balas angka WhatsApp | sesuai irisan |

## 9. Pola

- **Daftar panjang:** cari selalu ada dengan hitungan "N of M"; kelompok terlipat; 8 baris pertama lalu "Show all N"; saat cari, grup yang punya hasil terbuka otomatis.
- **Detail di tempat:** klik baris membuka accordion; satu terbuka sekaligus; "Save changes" + ⋯ di kaki detail.
- **Tambah:** tombol secondary di kepala kartu; untuk alur bertahap, sheet "Step N of M".
- **Berbahaya:** di ⋯ dengan teks merah dan "…", selalu ConfirmDialog.
- **Izin:** kartu bernomor di kolom chat, juga di Inbox dan rail bila datang dari latar.
- **Progres panjang:** progres di baris itu sendiri, kepala kartu menampilkan "1 downloading"; satu proses berat sekaligus.
- **Advanced:** satu tombol lipat "Advanced ▾" di kaki kartu, berisi pilihan jarang dan rincian teknis.

## 10. Teks

- Bahasa antarmuka Inggris, kalimat biasa (sentence case), satu gagasan per kalimat.
- Agent disebut "Works". Istilah mengikuti kamus istilah ramah (`rencana-fase-22.md` §3).
- Tombol = kata kerja ("Download", "Set Up", "Save rule and allow"); "…" hanya bila membuka langkah berikutnya.
- Angka dengan satuan ("19 GB", "42s", "$0.30 / $2.50"); hitungan "N of M"; waktu relatif ("2 days ago").
- Galat menyebut apa yang terjadi dan langkah berikutnya dalam satu atau dua kalimat.
- Tidak ada kalimat kosong (mis. "What this model can do.") dan tidak mengulang judul.

## 11. Aksesibilitas

- Fokus terlihat: garis 2 px aksen, offset 2 px.
- Kontras teks minimal 4.5:1 (nilai dihitung di `apple-design.md` §2.2).
- `aria-expanded` pada lipatan, `role="radiogroup"` pada segmented, `role="switch"` pada switch, `role="progressbar"` dengan nilai, `alertdialog` pada konfirmasi.
- Semua alur bisa dengan keyboard: panah di daftar dan menu `/`, Enter memilih, Esc menutup lapisan teratas.

## 12. Aturan mockup

1. Satu berkas HTML per fase (`docs/design/mockup-<fase>.html`), token dan komponen disalin dari mockup terakhir, tanpa dependensi selain font dan ikon CDN.
2. Bingkai mockup: bar atas lengket dengan tab tampilan + tombol tema; catatan (`mk-note`) menyebut irisan dan keputusan; `mk-flag` untuk hal yang perlu konfirmasi; chip keadaan per tampilan.
3. Setiap keadaan bisa dibuka lewat hash (`#v=…&state=…&w=720&theme=dark&bare=1`) untuk tangkapan layar.
4. Wajib digambar: terang dan gelap, lebar 720 dan 1280, semua keadaan §8 yang relevan.
5. Tiap pilihan visual ditanyakan ke pemilik sebelum digambar (pilihan ganda, rekomendasi pertama). Nomor umpan balik N = foto N.
6. Diperiksa dengan tangkapan layar (Edge headless atau tab Orca) sebelum PR.

## 13. Checklist review UI (jawab ya/tidak)

1. Hanya satu primary di permukaan ini?
2. Baris ≤ 2 tombol?
3. Semua warna dari token §2, tidak ada hex lepas?
4. Ukuran huruf hanya dari skala §3?
5. Radius dan garis dari §4?
6. Bayangan hanya pada benda melayang?
7. Keadaan kosong, memuat, gagal, nonaktif ada?
8. Gelap dan 720 px benar?
9. Keyboard dan pembaca layar menjangkau semuanya?
10. Teks mengikuti §10?
11. Komponen bersama dipakai (bukan `<button>` mentah)?

## 14. Penyimpangan dari Apple HIG yang disengaja

| Works | Apple HIG |
|---|---|
| Jawaban agent memakai serif 16 px | Sistem sans di seluruh UI |
| Kartu izin bernomor di dalam kolom chat | Alert modal |
| Paling banyak dua tombol per baris, sisanya ⋯ | Tidak dibatasi |
| Garis rambut 0,5 px di semua pemisah | Pemisah sistem |
| Segmented di puncak pane panjang | Tab bar / sidebar bertingkat |
| Inter + JetBrains Mono | SF Pro + SF Mono |
| Progres unduhan di baris daftar | Jendela progres terpisah |
