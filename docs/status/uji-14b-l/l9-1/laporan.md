# L9.1 Bukti merah N14b-8 dan seed katalog N14b-9 · 2026-11-16

Cabang `fase-14b-l9-1-bukti-seed` dari `origin/main`. Tidak ada komponen di `apps/ui/src/components` atau `routes` yang diubah di commit; mutasi hanya sementara dan dikembalikan dengan `git checkout <berkas>`.

## N14b-8 · merah lalu hijau

Uji yang menjaga tiap temuan (di `apps/ui`, `npx vitest run --maxWorkers=2 <berkas> -t "<nama>"`). Dasar (sebelum mutasi): ketiganya hijau.

| Temuan | Uji penjaga | Mutasi sementara | Merah | Hijau setelah dikembalikan |
|---|---|---|---|---|
| M6.1 | `session-rail.test.tsx` › "chat.tsx tidak lagi punya panel berkas tiga varian (M6.1)" | tambah baris `// translateX` ke `routes/chat.tsx` | `AssertionError: translateX: expected true to be false` | 1 passed |
| S7.1 | `ui/tool-list.test.tsx` › "nama dipotong di 120 karakter…" | A: hapus `truncate` di baris nama (`tool-list.tsx:198`) | `expected 'min-w-0 max-w-[40%] shrink-0 font-mon…' to contain 'truncate'` | 11 passed |
| S7.1 | idem | C: hapus `max-h-[60vh]` | `expected null to be truthy` | 11 passed |
| S7.1 | idem | D: `TOOL_NAME_LIMIT = 120` → `200` | **tetap hijau** (uji buta: membandingkan dengan konstanta sendiri) → diperbaiki | sesudah perbaikan: `expected 200 to be 120` (merah), lalu 11 passed |
| P3.2 | `knowledge/catalog-tab.test.tsx` › "searches and filters the compact list, and shows 30 rows first" | A: `slice(0, items.length)` (tanpa batas baris) | `expected <span> to be null` (item-35 ikut tampil) | 21 passed |
| P3.2 | idem | B: batas awal `useState(30)` → `50` | idem | 21 passed |

Tindakan:
- **M6.1:** uji sah. Catatan: penjaganya pemeriksaan teks sumber (daftar kata terlarang), bukan perilaku tata letak; bukti perilaku ada di skenario sapuan `files-open` (Electron, tidak dijalankan di sini).
- **S7.1:** satu uji diperbaiki (hanya berkas tes `tool-list.test.tsx`): sekarang menegaskan angka literal 120 (`expect(TOOL_NAME_LIMIT).toBe(120)`, 120 karakter utuh, 121 dipotong ke 120). Mutasi D membuktikan perbaikan itu menjaga angka.
- **P3.2:** uji sah, merah pada dua mutasi.
- Tidak ada uji yang ditutup tanpa bukti.

## N14b-9 · seed katalog

Sumber jumlah: `curated_catalog.load()` = **20** item bawaan (`catalog/curated.json`: 12 skill, 8 mcp). Audit P3.2 mencatat **143** item di halaman Catalog (bundel + folder manifes pemilik, `catalog_feed`). Seed kini menambah **123** item skill (143 − 20, dihitung dari sumber bawaan, bukan angka tetap) lewat folder manifes `<data-dir>-catalog/seed-catalog.json`, di luar data Works, lalu mengarahkan `catalog_feed` ke folder itu (`set_folder`). Total tampilan = 143.

- Deterministik: id `seed-catalog-001…123`, hash dari `sha256("seed-catalog-<n>")`, tier/lisensi/Windows/requires/ringkasan bergilir menurut indeks; tes menghapus berkas dan memastikan hasil identik byte demi byte.
- Idempoten: seed kedua mengembalikan `catalog: 0`.
- Tes baru: `test_seed_catalog_totals_143_valid_items_deterministically` (nol galat folder, `len(all_items()) == 143`); `made` di tes seed kini memuat `"catalog": 123`.
- Item mcp tidak ditambahkan (hash definisi harus cocok `manifest_hash`); 8 mcp bundel sudah memberi keragaman jenis.

## Tidak diperiksa
- Sapuan Electron tidak dijalankan (Catalog dengan 143 item ada di seed, tetapi belum ada skenario sapuan khusus Catalog; rute `#/knowledge` ada di daftar kontrol-seragam). Pemakaian di L9.2.
- Suite vitest penuh dan Electron: hanya di CI / L9.2.

## Diambil dari T-12
Commit `0e18dccc` (T-12, PR 629: `autoCodeSplitting: !process.env["VITEST"]` di `apps/ui/vite.config.ts`) di-cherry-pick agar CI main stabil: `chat-slash-hint.test.tsx` goyah di CI PR ini, bukan karena perubahan L9.1.
