# 31e.9c 🔒: profil singkat dan batas SOUL, MEMORY, catatan Team

Status: **belum selesai, serah terima** (batas 2 kali compact tercapai, 2026-12-26). Cabang `fase-31e-9c-batas-ingatan`, dari `origin/main` 718d63190. Belum ada PR.

## Sudah dibuat
- `services/agent/agent_context/documents.py`: batas MEMORY 800 token dan catatan Team 500 (dipilih menurut relevansi, semat selalu ikut, isi yang muat dikirim persis), `soul_over_limit` (> 1.000, SOUL tetap utuh), profil singkat (tetap 200, berjalan 14 hari 150).
- Aturan baru `agent_context/rules/classic/profile.md` dan `memory-more.md`.
- `store/migrations/0093_memory_pins.sql` dan `store/memory_pins.py`: semat hanya di store (tanpa API, UI, tool). Pemicu DB menghapus semat saat ingatan, Bot, atau Team dihapus.
- `prompt_builder.py`: batas hanya berlaku bila `memory_search` ada di `tool_names`; tanpa itu dikirim utuh.
- `capabilities.py` + `agent_memory.recall_block(exclude=)`: profil masuk bagian memori; yang sudah tampil di profil tidak diulang. Profil yang gagal dibaca hanya dicatat di log.
- `bot_memory.py` + `tools_memory.py`: `memory_search` menemukan baris MEMORY dan catatan Team, juga lewat pencarian makna bila tersedia.
- `bot_upkeep.py`: baris tersemat tidak ditulis ulang perapian otomatis (tambahan kecil di luar daftar; sebut di PR).
- `test_agent_context_documents.py`: 21 tes.

## Keputusan koordinator (run_07d0ad7c8e91)
Semat hanya fungsi store. Profil hanya ingatan yang sudah berlaku dan asalnya pemilik atau disetujui; yang stale tidak masuk kecuali disemat. MEMORY dipotong hanya bila `memory_search` bisa menemukan sisanya saat itu juga. Aturan 13 ditandai sebagian, sisa "tombol semat 31e.11".

## Verifikasi terakhir (`run_offline_tests.py -k <pola>`)
| Pola | Hasil |
|---|---|
| `agent_context` | 36 tes, **1 gagal** (loader: aturan baru belum ada di rekaman) |
| `import_cycles` | **gagal**: siklus 177 → 179 (`agent_context.documents`, `store.memory_pins`) |
| `docs_sync` | **gagal**: modul baru belum ada di peta kode `services/agent/docs/` |
| `bot_memory_isolation` | 12 lulus |
| `memory_recall` | 7 lulus |
| `memory_curator` | 28 lulus |
| `repo_hygiene` | 10 lulus |
| `migration_upgrade` | 20 lulus |

Ukuran MEMORY + catatan Team pada Bot penuh: 8379 token sebelum, 1294 sesudah (tokenizer `estimate_tokens`, termasuk tag).

Belum dibuktikan: tes baru gagal pada kode lama (tes ditulis lebih dulu, tetapi tidak dijalankan terhadap kode lama).

## Sisa pekerjaan
1. Putus siklus impor: `documents.py` dan `memory_pins.py` tidak boleh ikut siklus (lihat `test_import_cycles.py`).
2. Peta kode di `services/agent/docs/` untuk modul dan tabel baru.
3. Tambah kasus di `test_agent_context_prompts.py` `_collect()` (Bot melebihi batas dengan `memory_search`, dan profil), lalu `--record-new`. Sebut kasus baru satu per satu; kasus lama tidak diharapkan berubah.
4. Jalankan `test_learning_agresif_21_5`, `test_belajar_sisa_21_7_7`, tes `bot_upkeep`, `test_route_inventory`, tes `context_usage`.
5. Aturan 13 di `docs/contracts/agent-context.md`: sebagian.
6. `securitymaxxing:diff`, lalu PR 🔒 ke `main`, kawal sampai `ci-ok` hijau. Jangan merge.

## Untuk review keamanan dan 31e.10
- Baris MEMORY Bot dan catatan Team yang dicari lewat makna dikirim ke penyedia embedding (disamarkan dulu). Vektor hanya di memori proses.
- Menyunting baris yang disemat menghilangkan sematnya. 31e.10 harus menampilkannya.
- Gabungan kurator yang menghapus ingatan tersemat ikut menghapus sematnya (perlu persetujuan pemilik).
- Baris lama yang tersimpan otomatis sebelum 22.1-a tidak bisa dibedakan asalnya, jadi bisa masuk profil.

## Yang dirasakan pemilik
Bot dengan catatan panjang hanya mengirim bagian yang paling terkait dengan pesan, ditambah yang disemat. Sisanya tetap tersimpan dan dicari Bot saat perlu. Catatan yang masih muat dikirim seperti sebelumnya.
