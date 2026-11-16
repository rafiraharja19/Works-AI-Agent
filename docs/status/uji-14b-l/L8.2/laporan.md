# L8.2 Skenario sapuan `kontras-render` (19e)

Alat ukur, belum gerbang CI. Jalankan: `cd apps/desktop && node test/ui-sweep.mjs --tier kontras [--scope kontras-render:chat]` (butuh `npm run build` di apps/ui). Tier baru `kontras` = terang + gelap, lebar 1280, skala 1.

## Alat
- `apps/desktop/test/ui-sweep-scenarios.mjs`: helper `srgb/over/ratio/effective/contrastFindings` di `PAGE_HELPERS`. Warna apa pun dinormalkan ke sRGB lewat canvas (digambar di atas hitam dan putih untuk memulihkan alfa tanpa kehilangan presisi); latar dikomposisikan dari elemen sampai leluhur solid (dasar putih); opasitas leluhur dikalikan ke alfa teks. Ambang 4,5:1, 3:1 untuk teks besar (>= 24 px atau >= 18,66 px tebal).
- Skenario: `kontras-render:alat` (uji alat), `:chat`, `:audit-ascii`, `:inbox`, `:knowledge`, `:tasks`, `:settings`.
- Temuan = ukuran (metric) di laporan JSON dan konsol; `SWEEP_KONTRAS_GATE=1` mengubahnya jadi kegagalan `kontras-rendah` (untuk saat alat dijadikan gerbang).
- Pengecualian: `ui-sweep-known.json`, `kind: "kontras-pengecualian"`, `selector` + `reason` wajib (dilemparkan galat bila kosong): teks nonaktif (`[disabled]`, `[aria-disabled]`) dan dekoratif (`[aria-hidden]`, `.sr-only`). `ui-sweep.mjs` tidak menganggapnya entri kegagalan dikenal.
- Dilewati dan dihitung terpisah: teks dengan animasi/transisi non-infinite pada leluhur atau opasitas kumulatif < 1 (warna belum final atau teks nonaktif). Tanpa ini hasil bergoyang (judul sidebar yang fade-in).
- Batas: latar `background-image`/gradasi tidak diukur.

## Uji alat sendiri
`kontras-render:alat` lulus: oklab di atas putih 6,00; latar oklab 6,00; rgba beralfa dan `color-mix` 3,95; putih di atas hitam 21; komposisi leluhur transparan 21; opasitas leluhur 3,95; elemen `#bbb` di atas putih dilaporkan.

**Mutasi tangan (sementara, styles.css dikembalikan):**
- Nilai `--color-composer-muted` diganti `rgba(128,128,128,0.4)`: skenario melaporkan "Manual" dan "Auto" di composer 1,56:1 (terang) / 1,66:1 (gelap). Terdeteksi.
- Token `composer-muted` dicabut seperti di rencana: **tidak** ada temuan kontras rendah di composer, karena kelas tanpa token berarti warna diwarisi dari `composer-foreground` (kontras tinggi). Rencana mengira keluaran rendah; kenyataannya kasus A di composer jatuh ke warna teks utama (aman). Hal itu tercatat di sini, bukan dianggap kegagalan alat.

## Temuan (tidak diperbaiki di sini)
Dua kali jalan penuh berturut-turut: daftar temuan identik (jumlah teks yang terukur berbeda sedikit karena waktu muat chat).

| Rasio terang / gelap | Elemen | Layar | Dugaan |
|---|---|---|---|
| 4,37 / 4,36 (Inbox 3,91 / 3,60) | badge angka `text-accent` di atas `bg-accent/12` (sidebar, Inbox) | semua | Teks `accent-link` di atas tint aksen sedikit di bawah 4,5 pada latar sidebar sebenarnya; tes token mengukur di atas surface |
| 4,37 / 4,36 | chip "New" `text-accent-link` di atas `bg-accent/12` | Settings | sama |
| 3,91 / 3,60 | item terpilih segmented control (Memory, Scheduled, Collapsed): `accent-link` di atas tint | Knowledge, Tasks, Settings | sama; tombol terpilih tampil di atas latar tint |

Semuanya satu kelas: `accent-link` di atas tint `accent/12`. Perbaikan kemungkinan satu token (tint atau varian teks), tapi memengaruhi banyak layar; diserahkan ke main chat/pemilik, bukan satu baris yang jelas.

Uji: `design-tokens` + `motion` 123 lulus; typecheck bersih; lint 0 galat. PNG sapuan: `kontras-render_knowledge-*.png`.
