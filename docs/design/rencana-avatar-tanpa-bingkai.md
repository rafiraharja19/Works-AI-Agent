# Rencana: avatar baru dan avatar tanpa bingkai (35.6g)

Status: **disetujui pemilik 2026-12-30** (aturan bingkai dan 30 avatar); kode belum dikerjakan. Mockup: [mockup-avatar-tanpa-bingkai.html](mockup-avatar-tanpa-bingkai.html). Berkas gambar: [avatar-bot/](avatar-bot/).

## 1. Permintaan pemilik (2026-12-29)

1. Tambah sekitar 20 avatar yang berbeda, bertema mirip, tanpa latar.
2. Bingkai avatar bot dan Team mengikuti bentuk gambarnya: tanpa avatar tetap seperti sekarang, dengan avatar hanya gambarnya yang tampil.

## 2. Kondisi sekarang (`origin/main` @ `c43952b24`)

- Ada 10 avatar templat, semuanya berlatar warna penuh (WebP RGB tanpa transparansi).
- Gambar dipotong bulat oleh `mediaClass` di `bot-avatar.tsx`, lalu ditaruh di dalam bingkai gradasi. Untuk Team bingkainya kotak membulat, jadi warna gradasi terlihat di sudutnya.
- Bingkai ditulis ulang di enam tempat: `TeamAvatar` (`team-list.tsx`), `EntityAvatar` (`team-controls.tsx`), `Initials` (`team-draft-review.tsx`), `bot-first-screen.tsx`, `create-bot-modal.tsx`, dan `cross-team-activity-popover.tsx`. `BotAvatarContent` hanya mengisi bingkai, sehingga tidak bisa menghilangkannya.

## 3. Avatar

- **20 baru:** Star, Moon, Shroom, Ghost, Cactus, Penguin, Fox, Frog, Owl, Octo, Robo, Ember, Planet, Sun, Panda, Chick, Whale, Berry, Bee, Turtle (`bot-avatar-11-star` sampai `bot-avatar-30-turtle`). Digambar sebagai vektor untuk Works; sumber SVG ada di `avatar-bot/svg/`.
- **Gaya (arahan pemilik 2026-12-30):** datar, bentuk geometris sederhana, tanpa garis tepi, gradasi, atau bayangan; satu warna badan pastel dengan aksen kecil; wajah minimal berwarna `#2F3542`. Latar pastel dan ruang kosong untuk potongan bulat dari arahan itu tidak dipakai, karena avatar templat tampil tanpa bingkai (§4). Warna latarnya tetap dicatat di `color` pada `manifest.json`.
- **10 lama:** gambar sama, latarnya dilepas, dan diperbesar supaya memenuhi kotak. `id` tidak berubah, jadi bot yang sudah memakainya langsung mendapat versi baru.
- Format: WebP transparan 512 dan 128 px, total 711 KB untuk 60 berkas.
- `manifest.json` berisi 30 entri. Tag peran baru dipakai saat Works memilih foto untuk draf Team; tag 10 avatar lama tidak berubah.

## 4. Aturan bingkai

| Keadaan | Tampilan |
|---|---|
| Tidak ada avatar | Seperti sekarang: gradasi dan inisial; bot bulat, Team kotak membulat |
| Avatar templat | Hanya gambar, tanpa potongan bulat, warna, atau garis |
| Unggahan dengan latar transparan | Hanya gambar, sesuai bentuknya |
| Foto unggahan biasa, GIF, atau video | Dipotong bulat, tanpa warna gradasi di belakangnya |
| Sedang dimuat atau gagal dimuat | Bingkai dan inisial |

Foto biasa tetap dipotong bulat karena latarnya bagian dari foto; tanpa potongan, yang terlihat adalah kotak.

Lencana status tetap di sudut kanan bawah, dengan ukuran avatar yang sama.

## 5. Irisan

| Irisan | Isi | Berkas utama | Selesai bila | Uji | Ukuran |
|---|---|---|---|---|---|
| 35.6g | **30 avatar transparan dan bingkai hanya untuk inisial** | `assets/bot-avatars/*`, `bot-avatar.tsx`, enam tempat di §2, `avatar-picker.tsx` | Sesuai mockup; tidak ada bingkai saat gambar tampil | Vitest dan uji interaksi 35.6f | S-m |

Langkah untuk worker:

1. Pindahkan `docs/design/avatar-bot/*.webp` dan `manifest.json` ke `apps/ui/src/assets/bot-avatars/` dengan `git mv`, menimpa 10 yang lama. Folder `svg/` tetap di `docs/`.
2. Buat satu komponen `BotAvatar` di `bot-avatar.tsx` yang memiliki bingkai sekaligus isinya, dengan ukuran dan bentuk inisial sebagai prop. Ganti enam tempat di §2 dengan komponen itu, termasuk saat memuat dan gagal.
3. Tandai unggahan diam yang punya piksel transparan setelah dipotong: `avatar_meta.cutout = true`. Kolom `avatar_meta` sudah ada dan menerima objek JSON, jadi tidak perlu migrasi. Tambahkan `avatar_meta` ke `AvatarFields`; `INITIALS_AVATAR` dan pilihan templat harus mengosongkannya. Unggahan lama tanpa tanda dianggap foto biasa.
4. Pemilih foto: daftar bisa digulir supaya Upload photo dan tombol bawah selalu terlihat; ubin tanpa potongan bulat. Teks potong menjadi "Drag to move, scroll to zoom. Photos show as a circle; images with a transparent background keep their shape."
5. Periksa avatar bot di tab (`tab-meta.tsx`) supaya tidak memotong bulat gambar templat.

Uji yang wajib: templat tanpa gradasi dan tanpa `rounded-full` di keenam tempat; `id` templat tidak dikenal dan gambar gagal kembali ke inisial; unggahan transparan, foto biasa, dan video sesuai §4; ganti dari unggahan transparan ke templat atau inisial tidak menyisakan tanda; semua berkas di manifest ada dan punya transparansi.

## 6. Di luar cakupan

- ~~Avatar bergerak~~ (dicabut 2026-12-30, lihat §8), avatar subagen (`SubagentAvatar`), dan foto di kartu usulan bot yang memang hanya memakai inisial.
- Mengganti avatar pada templat Team bawaan (`bot_templates/catalog.py`).

## 7. Batas pemeriksaan

- Gambar diperiksa mata pada 24, 36, dan 180 px di latar terang dan gelap. Mockup dilihat di Chrome pada lebar 1180 px (versi pertama terang dan gelap, revisi avatar terang); uji interaksi jsdom 16 lulus, 0 gagal.
- Belum diperiksa di aplikasi Works. Itu tugas worker 35.6g.

## 8. 35.6h — Empat puluh avatar bergerak (permintaan pemilik 2026-12-30)

"Ganti avatar dan GIF yang sudah ada dengan ini." Foto dan GIF unggahan pengguna tidak disentuh.

- 40 avatar animasi (sumber 512 px, 48 bingkai, 2,4 detik; disimpan 24 bingkai 100 ms) menggantikan 30 avatar templat. `scripts/build-bot-avatars.py` membuat WebP animasi 80 px (daftar, rail) dan 128 px (pemilih, layar Bot) serta satu gambar diam 128 px; folder sekitar 5 MB atau kurang.
- Tanpa migrasi: `manifest.json` mencatat `legacy` per avatar, sehingga ke-30 id lama tetap tampil (nama sama; panda→Bear, clover→Flower, sprout→Leaf, mochi→Pebble, blue→Hex, jelly→Wisp, cat→Biscuit, bunny→Heart). Backend sudah menerima id apa pun yang berpola `bot-avatar-NN-nama`.
- Gerak diputar di chat, tab, halaman Bot, dan pemilih. Reduce motion (`data-motion` atau `prefers-reduced-motion`) dan jendela tersembunyi menampilkan gambar diam, langsung saat berubah (TB-15 tetap berlaku). Saat dimuat atau gagal: gambar diam, lalu inisial.
- Panel samping (keputusan pemilik 2026-12-30, hemat tenaga): daftar Team/Bot dan rail diam secara bawaan. Bergerak hanya saat status Working (sumber yang sama dengan ikon Working), baris ditunjuk, atau difokuskan lewat keyboard. Animasi tidak dipasang saat diam. Berlaku juga untuk unggahan bergerak (poster saat diam).
- Di pemilih (40 ubin) hanya ubin yang ditunjuk, difokuskan, atau terpilih yang bergerak: saat semua ubin berputar, pemilih terbuka menambah sekitar 49% satu inti (ubinnya sendiri sekitar 16%). Angka lengkap ada di [status](../status/avatar-tanpa-bingkai.md).

