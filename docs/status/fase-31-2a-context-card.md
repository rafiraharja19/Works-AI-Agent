# Fase 31.2a — Mockup ContextCard stacked bar (C5)

Branch `fase-31-2a-context-card-mockup`. Hanya mockup; tanpa kode fitur. Berkas: `docs/design/mockup-context-card.html` (`?state=normal|nolimit|low|over|zero|attach|tip&theme=light|dark&w=720|1280|1920&shot=1`). Screenshot: `docs/design/screenshots/fase-31-2a-context-card/` (18 PNG: 7 keadaan x 2 tema di 1280, plus normal di 720 dan 1920 x 2 tema).

Kontrak data: PR #921 (31.1, belum merge saat mockup ditulis): `breakdown[{source,tokens,count}]`, `used_tokens` = jumlah, `autocompact_buffer_tokens` = 20% limit (angka tampilan), `free_tokens`, `tokens_until_autocompact`; limit/model null bila tidak dikenal.

## Yang digambar
- Header: ikon Gauge + "Context", chip "Estimated"; "N% used" + "used / limit".
- Stacked bar satu baris (`role="img"` + ringkasan): messages `--chart-1`, system prompt `--chart-3`, MCP tools `--chart-2`, skills `--chart-4`, memory `--chart-5`, system tools `--muted`, attachments `--muted` + garis diagonal, Autocompact buffer garis diagonal `--border-emphasis`, Free space `--bg-elev-2` + garis tepi. Tanpa hex baru.
- Daftar: swatch, nama (Inggris), "N items" bila count>0, token, persen dari limit. Footer: "NK until auto-compact" + Button secondary 24 "Compact session"; catatan perkiraan.
- Keadaan: terang/gelap; inspector 288 px dan panel lebar 600 px (2 kolom) di halaman 720/1280/1920; limit null; sisa kecil (<=10% limit, `--status-warning*`, ikon + teks); melebihi buffer (danger, Compact jadi primary); kategori kosong disembunyikan; attachments tampil bila ada; tooltip segmen/baris.
- Kontras (swatch vs latar kartu `#f2f2f7`/`#171717`): terang chart-1 3,6, chart-5 3,27, chart-2 dan chart-3 di bawah 3:1 tanpa cincin; gelap semua >= 3,78. Solusi: tiap swatch/segmen diberi cincin 1px `color-mix(--fg 50%, transparent)` (>= 3:1 di kedua tema); nama + angka tetap membawa info (tidak hanya warna).

## Keputusan untuk pemilik
1. Urutan kategori: **(Recommended)** urutan tetap sesuai kontrak data (Messages, System prompt, MCP tools, Skills, Memory files, System tools, Attachments) / urut menurun menurut token / urutan foto rujukan.
2. Kategori count/token 0: **(Recommended)** sembunyikan (Attachments, Memory, Skills saat 0) / tampil redup (opacity .55, digambar di keadaan `zero` sebagai pembanding).
3. Attachments: **(Recommended)** tampil hanya bila token > 0 / selalu tampil.
4. Perilaku "Compact session": **(Recommended)** memanggil `onCompact` yang sama dengan "Shorten history" sekarang (ringkas riwayat; disabled saat giliran berjalan) / dialog konfirmasi dahulu / tombol dihapus sampai auto-compact ada.
5. Limit null: **(Recommended)** hanya daftar + "About NNK tokens", tombol Compact tetap ada / sembunyikan tombol.
6. Aksesibilitas bar: **(Recommended)** `role="img"` + `aria-label` ringkasan (used/limit, 3 terbesar), segmen `aria-hidden`; daftar membawa detail / `role="meter"` seperti sekarang.
7. Warna kategori ke-6/7 (hanya 5 `--chart-*`): **(Recommended)** System tools = `--muted`, Attachments = `--muted` bergaris diagonal (sesuai foto: kategori kecil abu-abu) / tambah token chart-6/7 (hex baru, perlu persetujuan token).
8. Baris "N items" tidak bisa diperluas (kontrak data tidak punya rincian item): **(Recommended)** teks saja / panah buka-tutup disiapkan untuk fase berikut.
9. Header lama (bar 56x4 + persen di ringkasan InspectorCard): **(Recommended)** tetap ringkas bar kecil sama saat kartu tertutup / dihapus.

## Sisa
Persetujuan pemilik atas screenshot, lalu 31.2b (implementasi `ContextCard` memakai `breakdown`; bergantung merge #921).
