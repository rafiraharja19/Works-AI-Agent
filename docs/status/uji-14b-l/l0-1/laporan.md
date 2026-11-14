# Laporan 14b-L L0.1: mockup landing

Seksi baru `landing` di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (tautan di daftar isi). Tanpa kode aplikasi. Render: Microsoft Edge headless (bukan Electron), 1100×760, terang + gelap. Tiap keadaan = satu tombol `.ctl`.

## Keadaan
| Keadaan | Terang | Gelap |
|---|---|---|
| Awal: sapaan 26/600 + composer di tengah (768 px = `--chat-column-width`, radius 20) | `landing-awal-light.png` | `landing-awal-dark.png` |
| Setelah pesan pertama: composer turun (hanya `translateY`, 250 ms `--ease-standard`, lebar tetap); sapaan hilang, pesan muncul | `landing-pesan-light.png` | `landing-pesan-dark.png` |
| Tanpa kunci: kartu peringatan (hairline warning, radius 10, padding 8px 12px, 13px) + tombol "Open Models & keys"; send nonaktif | `landing-tanpa-kunci-light.png` | `landing-tanpa-kunci-dark.png` |
| `#/pair` kosong (dengan sidebar): ikon, "Open Settings › Remote" di komputer, tombol Back | `landing-pair-light.png` | `landing-pair-dark.png` |

Tanpa chip saran (keputusan P4). Reduced motion: transisi dimatikan lewat `prefers-reduced-motion`.

## Beda dengan Works sekarang (`apps/ui`)
1. **Lebar composer landing:** Works `max-w-2xl` (672 px) di `chat-composer.tsx:467`, bukan `--chat-column-width` (48 rem = 768 px). Rencana L0.1 meminta `--chat-column-width`; mockup memakai 768.
2. **Radius composer:** Works `rounded-3xl` (24 px); rencana dan mockup 20 px.
3. **Transisi pesan pertama:** Works memakai dua cabang terpisah (`isLanding` memasang `ChatLandingState`, lainnya memasang daftar pesan + composer chat), jadi composer berpindah tanpa animasi posisi. Mockup menganimasikan posisi vertikal.
4. **Tanpa kunci:** tidak ada keadaan ini di landing Works; mockup baru.
5. **`#/pair` kosong:** Works (`routes/pair.tsx`) hanya menampilkan satu kalimat muted tanpa ikon, tanpa tombol Back.
6. Sapaan (26 px / 600) dan teks "Hi there! What can I help with?" sama dengan Works.
7. Placeholder: Works berputar 5 teks tiap 3 detik; mockup menampilkan satu (statis).

## Keputusan pemilik (2026-11-14)
1. Composer landing 768 px (`--chat-column-width`), radius 20: sesuai mockup (Works sekarang 672/24 perlu disesuaikan di L4.1).
2. Tanpa kunci: sesuai gambar. Kartu di atas composer, teks "No API key is set. Add a key to start chatting." + "Open Models & keys", teks bisa diketik, Send nonaktif.
3. `#/pair`: sidebar Works tetap tampil. Mockup diubah: sidebar + area isi, ikon + langkah + Back. PNG pair diambil ulang.
4. Setelah pesan pertama: sapaan memudar bersamaan dengan composer turun (sesuai gambar).

## Belum/Tidak dicek
- Interaksi nyata di Electron; ukuran jendela sempit/lebar (hanya 1100 px).
- Placeholder berputar dan mode Incognito pada landing tidak digambar.
- `scripts/mockup-spec.mjs` tidak dijalankan (L0.8).
- Transisi diverifikasi hanya lewat keadaan akhir tangkapan layar, bukan rekaman gerak.
