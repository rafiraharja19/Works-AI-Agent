# Laporan 14b-L L0.2: mockup Settings lanjutan

Seksi baru `settings-lanjutan` di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (tautan di daftar isi). Tanpa kode aplikasi. Render: Microsoft Edge headless (bukan Electron), 1100 px lebar, terang + gelap; PNG dipotong setinggi modal. Satu grup `.ctl` dengan satu tombol per gambar (14 tombol untuk 10 permukaan; permukaan 1, 3, 4, 6, 8, 10 punya keadaan kedua). Pola mengikuti seksi `settings`: judul kelompok 14/600 di luar kartu (P23), kartu grouped (P24: terang = kartu putih di atas latar abu, gelap = kartu lebih terang dari latar), aksi form rata kanan dengan Batal di kiri (P21), tombol dan input `sm`/30 px. Pane panjang digambar penuh (tinggi modal mengikuti isi, tanpa gulir) agar utuh.

## Permukaan dan berkas (di folder ini; sufiks `-light.png` / `-dark.png`)
| # | Permukaan | Berkas |
|---|---|---|
| 1 | Search settings: input 30 px di atas nav; hasil = baris `.it` dua baris (judul bergaris-sorot kata cocok + nama pane); target di pane memakai `--bg-accent` (memudar 1,5 dtk; tombol "Putar sorotan" memutarnya) | `01-search` |
| 2 | ToolList (di Subagents › profil › Tools): toolbar Search + filter + urut, grup per sumber terlipat (Built-in terbuka, GitHub/Filesystem/Browser tertutup), subgrup "Read-only tools"/"Write tools", kontrol "Select all"/"Clear" per grup dan subgrup, ellipsis + tooltip pada nama panjang, "3 of 113 selected", tinggi ≤ 60% | `02-toollist` |
| 3 | Daftar MCP ringkas: titik 7 px, nama, satu pill; chips Connected / Needs sign-in / Error / Pending dengan hitungan; baris tidak Connected memuat alasan satu baris. Chip bisa diklik | `03-mcp`, `03-mcp-filter` (Needs sign-in) |
| 4 | Dialog Configure: satu baris berlabel per variabel (label + nama env mono), input rahasia bertitik + ikon mata, pill Set/Missing; "Advanced" terlipat berisi Remove per variabel dan "Add variable…" | `04-configure`, `04-configure-advanced` |
| 5 | Daftar kunci: ikon, nama, tanggal, "…abcd" mono, menu ⋯ (Replace… / Remove), "Add key…" | `05-keys` |
| 6 | Urutan model: pegangan seret, nomor, nama, tag Free/Vision, hapus; keadaan "diambil" (bingkai aksen + bayangan) dengan teks `aria-live`; Combobox "Add model…" dengan input + filter Free / Paid / Vision + hitungan | `06-order-grab`, `06-order-tambah` |
| 7 | Pembuat aturan: baris aturan dengan segmented Allow/Ask/Deny, "Command starts with / contains / is exactly", input mono, pratinjau kecocokan ("Would match 3 of your last 50 commands" + ✓/– per perintah), Advanced › "Edit as regex" | `07-aturan` |
| 8 | Belum disimpan: titik aksen di item nav, "Unsaved changes" di header pane, Cancel/Save di kartu; dialog "Leave without saving?" (Keep editing / Discard changes) saat pindah pane | `08-belum-disimpan`, `08-leave` |
| 9 | Pemilih ikon subagen: kisi 10×5 ikon 28 px, 5 tint semantik (netral, biru, hijau, oranye, ungu), pratinjau kartu | `09-ikon-subagen` |
| 10 | Settings › Chat › "Tool activity" (segmented Collapsed/Expanded) + pratinjau accordion "Ran 3 commands" tertutup/terbuka | `10-tool-activity-collapsed`, `10-tool-activity-expanded` |

## Beda dengan Works sekarang (`apps/ui`)
1. **Search settings:** tidak ada di Works (`routes/settings.tsx` hanya daftar `PANES`). Baru.
2. **Pane Chat:** Works tidak punya pane Chat (PANES: Appearance, Notifications, Personal, Models & keys, …). Gambar menambahkannya di grup General karena rencana L0.2/L3.4 menyebut "Settings › Chat". Pane Desktop, Diagnostics, Developer tidak digambar di nav (hanya disingkat), bukan dihapus.
3. **ToolList:** Works memilih tool subagen lewat daftar checkbox rata di `subagents-section.tsx` (`selectable`/`locked`), tanpa grup per sumber, tanpa pencarian, tanpa hitungan.
4. **Daftar MCP + chips:** Works `plugins-section.tsx` (Connectors) tanpa chips filter status; alasan per baris belum ada.
5. **Configure:** Works punya `mcp-env-editor.tsx` (editor env). Mockup memberi label per variabel, pill Set/Missing, dan memindahkan "Add variable…" ke Advanced.
6. **Kunci:** Works menampilkan lencana "Saved in the app · …last4" dan tombol Remove langsung (dengan konfirmasi). Mockup: menu ⋯ Replace/Remove dan "Add key…".
7. **Urutan model:** Works memakai tombol ArrowUp/ArrowDown di `providers-section.tsx`; tanpa seret, tanpa Combobox berfilter.
8. **Aturan:** Works `approvals-section.tsx` hanya Allow/Deny dengan pola regex (`Patterns are regular expressions`). Mockup menambah **Ask** dan pembuat "starts with / contains / is exactly" + pratinjau; mengubah model data (L3 perlu memutuskan nasib regex dan Ask).
9. **Belum disimpan:** Works tidak punya penanda atau dialog Leave.
10. **Ikon subagen:** tidak ada ikon/tint di profil subagen Works.
11. **Tool activity:** Works punya accordion aktivitas (`activity-group.tsx`) tetapi tanpa pengaturan keadaan awal.

## Keputusan pemilik (2026-11-14)
Semua jawaban = opsi (a)/rekomendasi.
1. ToolList di profil Subagents.
2. Pane Chat baru di grup General.
3. Tambah **Ask** (butuh perubahan backend; dicatat untuk L3).
4. Pembuat aturan 3 pilihan jadi utama; regex lewat "Edit as regex" di Advanced (ditambahkan di `07-aturan`).
5. Pratinjau = contoh dari 50 perintah terakhir.
6. Kunci memakai menu ⋯.
7. Dialog Leave dua tombol: Keep editing (kiri), Discard changes merah (kanan).
8. 50 ikon + 5 tint.
   **Koreksi 2026-11-15 (L0.8):** tint kelima = **ungu** (token `--t-pro` → `--border-pro`), bukan merah. Merah bukan tint subagen (khusus galat); set DB tint: neutral, blue, green, amber, violet (keputusan L1.1, tanpa migrasi). PNG `09-ikon-subagen` dirender ulang.
9. Nav terang tetap sama dengan latar pane, dipisah garis.
10. Sorotan hasil search `--bg-accent` memudar 1,5 dtk.

## Belum/Tidak dicek
- Interaksi nyata di Electron; ukuran jendela selain 1100 px; kontras diukur hanya secara visual.
- Rumah mockup (`mockup-14b.html` penuh dengan semua iframe) tidak dirender utuh di headless; hanya halaman mandiri tiap keadaan (isi iframe identik byte-per-byte dengan `srcdoc`, diperiksa lewat unescape).
- Gerak (sorotan 1,5 dtk, seret nyata, animasi buka/tutup grup) tidak direkam; hanya keadaan akhir.
- Ikon Tabler hanya untuk mockup; padanan Lucide dipilih saat implementasi (apple-design §7).
- Keadaan kosong/galat (tanpa hasil search, tanpa server MCP, kunci gagal disimpan) tidak digambar; dibahas L0.4.
- `scripts/mockup-spec.mjs` tidak dijalankan (L0.8).
