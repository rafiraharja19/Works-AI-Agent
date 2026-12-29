# 31e.9b bagian B: MEMORY Bot per baris, belajar per sesi, 60 soal uji

Branch `fase-31e-9b-bagian-b`. Sumber: `docs/design/rencana-agent-context.md` §4.10.

## Langkah 1: MEMORY Bot per baris (selesai)

- `services/agent/bot_lines.py` (pecahan `bot_upkeep`, masuk siklus impor lewat pengecualian aturan 17).
- Keputusan koordinator: hanya mengganti baris yang ada. **`add` ke dokumen MEMORY menunggu 35.7d** (pilihan tujuan simpan milik fase itu).
- Tes: `services/agent/test_memory_bot_lines_31e9b.py`.

Batas yang perlu diketahui:

- Hampir semua baris MEMORY Bot saat ini tulisan pemilik, jadi yang muncul kebanyakan usulan, bukan penggantian otomatis.
- Baris yang disetujui pemilik lewat usulan menjadi tulisan pemilik.
- Baris di atas 300 karakter tidak ditawarkan ke panggilan belajar.
- `memory_save` (tool) belum menyentuh MEMORY Bot.
- `memory_extract` (bila menyala) tetap bisa menyimpan fakta baru ke `memories` saat usulan baris pemilik belum dijawab.

## Langkah 2: belajar per sesi (belum)

## Langkah 3: 60 soal uji (belum)
