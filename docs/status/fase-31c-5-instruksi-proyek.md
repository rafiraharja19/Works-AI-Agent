# 31c.5: batas instruksi proyek bisa diatur

Branch `fase-31c-5-instruksi-proyek`. Acuan: `docs/design/adr-31c-konteks-prompt.md` §2.5 (dengan ralat).

## Selesai
- `ui-settings`: `instruction_chars` (4000, 500-16000, per berkas) dan `instruction_folders` (3, 1-8); dijepit, nilai rusak = bawaan.
- Keputusan koordinator (2026-12-25): angka karakter adalah batas per berkas; pagar total tetap 32.000, dibagi rata, tidak ada berkas dibuang.
- Folder di atas batas yang diturunkan tetap menyala; menyalakan folder baru dicegah dan jumlahnya ditampilkan.
- Kartu: dua isian angka, penanda potong per berkas dan pagar total.
- "Fast tasks": "Titles, summaries, and the Auto mode risk check".

## Sisa
- PR #1129: status CI dibaca di PR. Screenshot sudah diambil (di luar repo). Tinggal persetujuan pemilik; jangan merge.

## Temuan di luar cakupan
- `test_answer_style` lalu `test_b3_data.ContextTests` dalam satu proses gagal satu tes (`7 not greater than 146`); masing-masing lolos sendiri. Tidak melibatkan perubahan 31c.5.
