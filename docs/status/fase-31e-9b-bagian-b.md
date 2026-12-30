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

## Langkah 2: belajar per sesi (selesai, merge PR #1200)

- Perilaku dan batas: `services/agent/docs/memory.md` (31e.9b). Tes: `services/agent/test_memory_session_31e9b.py`.
- Panggilan model untuk sesi 1/5/20 giliran: dulu 1/5/20, sekarang 1/1/3; bila berselang-seling membaca web 1/2/4.
- Memori per sesi: dulu maks 2 per giliran, sekarang maks 6 per panggilan (sampai 8 giliran).
- Rekaman giliran 31e.5 tidak berubah.

## Langkah 3: 60 soal uji (belum dimulai)

Skrip seperti `services/agent/scripts/manual/eval_memory_ops.py`: tanpa `--run` hanya mencetak perkiraan. Bagian tanpa model menjadi tes biasa. Jangan menjalankan model sungguhan (mutu digabung ke 31e.14).
