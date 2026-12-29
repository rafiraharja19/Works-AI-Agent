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

## Langkah 2: belajar per sesi (belum selesai, di cabang WIP)

Sesi ini berhenti di batas 2 kali compact. Kode setengah jadi ada di cabang `fase-31e-9b-langkah-2-wip` (commit `9785f7222`, sudah di-push). Jangan merge apa adanya.

Sudah ada di cabang WIP:

- `learning_turn.py`: antrean di `app_settings` (`learning_queued_turns`), `enqueue`, `queued`, `flush`, `flush_soon`, `IDLE_SECONDS = 600`. Antrean dihapus setelah model menjawab. Tanda isi luar dan asal dicatat per giliran.
- `learning.py`: `trigger_for`, `review_turns` (satu panggilan untuk banyak giliran), `_said` (satu pesan dari giliran bersih harus memuat faktanya sendiri). `review_after_turn` tetap ada dengan tanda tangan sama.
- `main.py`: `_learning_loop` memanggil `flush` tiap 60 detik.
- `test_memory_session_31e9b.py`: 13 tes, 11 lulus, 2 gagal (dua pemicu di bawah belum dipasang).

Sisa pekerjaan:

1. `routers/conversations.py` `active_path`: `await asyncio.to_thread(learning_turn.flush_soon, except_conversation=conversation_id)` (import di tingkat atas).
2. `compaction.py` `compact_conversation`: `learning_turn.flush_soon(conversation_id=conversation["id"])` sebelum `refresh_summary` (import di tingkat atas; jangan menambah impor malas baru, aturan 17).
3. Sesuaikan tes lama ke kontrak baru (tinjauan tidak lagi per giliran): `test_learned_on_message.py`, `test_learning_pipeline_21_5.py`, `test_fase_34_1_side_chat_tools.py` (sekitar baris 660). Belum dijalankan terhadap kode WIP, begitu juga seluruh tes belajar, `test_import_cycles`, dan `test_docs_sync`.
4. Dokumen: `services/agent/docs/memory.md` (31e.9b dan paragraf belajar latar), aturan 18/19 di `docs/contracts/agent-context.md`.

Batas rancangan yang harus ikut dicatat: `memory_extract` (opsional, default mati) masih per giliran; "berpindah chat" dideteksi dari pemuatan `active-path`; panggilan model yang gagal membuang bahannya seperti dulu; kartu "learned" menempel di pesan terakhir sesi, tidak muncul saat giliran selesai.

## Langkah 3: 60 soal uji (belum dimulai)

Skrip seperti `services/agent/scripts/manual/eval_memory_ops.py`: tanpa `--run` hanya mencetak perkiraan. Bagian tanpa model menjadi tes biasa. Jangan menjalankan model sungguhan (mutu digabung ke 31e.14).
