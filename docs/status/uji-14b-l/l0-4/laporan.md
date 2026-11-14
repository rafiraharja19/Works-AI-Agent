# Laporan 14b-L L0.4: mockup keadaan bersama

Seksi baru `keadaan` di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (tautan di daftar isi). Tanpa kode aplikasi. Render: Google Chrome headless (bukan Electron), 1100×700, terang + gelap. Satu grup `.ctl` dengan 15 tombol, satu per keadaan. Kerangka (sidebar, toolbar, kolom 768 px, composer radius 20) sama dengan L0.1; kartu peringatan memakai pola L0.1 "tanpa kunci" (hairline, radius 10, padding 8×12, 13 px, tombol 12 px). Teks galat jawaban mengikuti kartu izin 11.2za.

## Keadaan dan berkas (sufiks `-light.png` / `-dark.png`)
| # | Keadaan | Berkas |
|---|---|---|
| 1 | Kartu peringatan **di bawah jawaban** (1 baris, ikon, teks sebab 11.2za, Retry) | `01-peringatan-jawaban` |
| 2 | Kartu peringatan sebagai **toast** (pil gelap `.toast`, teks + Retry, di atas composer) | `02-peringatan-toast` |
| 3 | **Banner offline di atas kolom chat** (lebar penuh, di bawah toolbar, tanpa tombol) | `03-peringatan-offline-atas` |
| 3b | Offline sebagai **strip di dock** (letak Works sekarang, untuk dibandingkan) | `04-peringatan-offline-dock` |
| 4 | **Halaman 404**: ikon, "Page not found", "There is nothing at this address.", "Go to Chat" | `05-404` |
| 5 | **Skeleton riwayat** sidebar (5 baris berdenyut) | `06-skeleton-riwayat` |
| 5b | **Skeleton buka percakapan** (gelembung pengguna + 2 paragraf) | `07-skeleton-percakapan` |
| 6 | **Spinner** satu-satunya: ikon berputar 16 px + "Loading…" 14 px muted | `08-spinner` |
| 7a | **EmptyState** Installed kosong (ubin ikon 30 px, kalimat 13 px, "Browse catalog") | `09-empty-installed` |
| 7b | EmptyState Reminders kosong ("New reminder") | `10-empty-reminders` |
| 7c | EmptyState Catalog gagal sinkron ("Retry") | `11-empty-catalog-gagal` |
| 7d | Perbandingan dua gaya ikon (A ubin `--surface-1`, B ikon polos) | `12-empty-dua-gaya-ikon` |
| 8a | **Gagal gambar**: kotak `--surface-1` + "Couldn't load this image." + Retry | `13-gagal-gambar` |
| 8b | **Gagal artifact**: kartu artifact berisi kartu galat + Retry | `14-gagal-artifact` |
| 9 | **DockHint**: satu pil di atas composer (K1: maksimal satu strip) | `15-dockhint` |

## Beda dengan Works sekarang (`apps/ui`)
1. **Banner offline:** Works menaruhnya sebagai strip di atas composer (`chat-notice.tsx`, tanpa ikon tutup, bg destructive/10). Rencana L0.4 meminta banner di atas kolom chat. Keduanya digambar (3 dan 3b).
2. **Kartu peringatan:** Works punya `ChatStreamStatus` (teks `text-foreground`, hanya border + ikon berwarna) dan strip `ChatNotice` (tanpa border) terpisah. Mockup: satu pola kartu (hairline + isi berwarna) untuk jawaban, toast, banner. Teks berwarna `--text-danger` mengikuti seksi lama `chat-changes`.
3. **EmptyState:** Works: ikon 20 px polos muted, tanpa ubin (`components/ui/empty-state.tsx`). Rencana: ikon 30 px `--surface-1`.
4. **Spinner:** Works sudah punya (`ui/spinner.tsx`, Loader2 16 px + teks); mockup sama.
5. **404:** teks Works (`routes/__root.tsx`) sudah "Page not found / There is nothing at this address. / Go to Chat"; mockup sama, ditambah ikon (Works tanpa ikon).
6. **Skeleton:** Works belum punya komponen skeleton bersama (hanya `animate-pulse` setempat). Mockup: bilah `--surface-0` berdenyut 1,2 dtk.
7. **Gagal gambar:** Works menyembunyikan gambar yang gagal begitu saja (`markImageAsFailed`, `chat-image-gallery.tsx`). Mockup menampilkan kotak pengganti dengan Retry.
8. **DockHint:** Works sudah punya pil (`dock-hint.tsx`, border hairline, rounded-full, teks 12 px); mockup sama.

## Pertanyaan untuk pemilik (rekomendasi pertama)
1. **Letak banner "backend offline"?** (a) di atas kolom chat, lebar penuh, tanpa tutup (rencana; gambar 03) · (b) tetap strip di atas composer seperti Works (gambar 04) · (c) keduanya: banner atas saat tidak ada jawaban sedang berjalan, strip bila composer fokus. Rekomendasi: (a).
2. **Gaya ikon EmptyState?** (a) ubin 30 px `--surface-1` berisi ikon 17 px (rencana) · (b) ikon 30 px polos muted, seperti halaman `#/pair` L0.1 (gambar 12). Rekomendasi: (a).
3. **Warna teks kartu peringatan?** (a) isi berwarna (`--text-danger` di atas `--bg-danger`, seperti mockup lama dan kartu L0.1) · (b) teks `--text-primary` dengan hanya border + ikon berwarna (seperti Works `ChatStreamStatus`, kontras lebih tinggi). Rekomendasi: (b) untuk gelap/AA; (a) bila ingin konsisten dengan mockup lama.
4. **Gagal gambar: tampilkan kotak pengganti + Retry (gambar 13) atau tetap disembunyikan seperti Works?** Rekomendasi: kotak pengganti.
5. **Toast galat memuat tombol aksi (Retry)?** (a) ya, tautan tebal bergaris bawah di dalam pil (gambar 02) · (b) tanpa aksi, hanya teks. Rekomendasi: (a).
6. **Teks UI baru (bahasa Inggris), setujui atau ubah:** "Couldn't rename the chat." · "This artifact couldn't be shown. The rest of the answer is fine." · "Couldn't load this image." · "No skills or tools installed yet. Browse the catalog to add some." · "No reminders yet." · "Couldn't sync the catalog. Check your connection, then try again." · "Link copied". Teks sebab jawaban ("Your AI provider is rate limiting…") dan teks offline diambil dari Works.

## Belum/Tidak dicek
- Interaksi nyata di Electron; lebar selain 1100 px; kontras hanya dinilai visual.
- Gerak (denyut skeleton, putaran Spinner, toast masuk/keluar) tidak direkam: PNG statis (animasi dimatikan saat render).
- Tombol `.ctl` dan penyatuan lewat iframe `srcdoc` diperiksa dengan render berkas mandiri yang identik; seksi tidak dirender di halaman induk utuh.
- Varian keadaan lain (peringatan kuning/`warning` selain kartu "tanpa kunci" L0.1, toast sukses, 404 pada lebar sempit) tidak digambar.
- Ikon Tabler hanya untuk mockup; padanan Lucide dipilih saat implementasi (apple-design §7).
- `docs/status/rencana-14b-lanjutan.md` tidak diubah (milik main chat). `scripts/mockup-spec.mjs` tidak dijalankan (L0.8).
