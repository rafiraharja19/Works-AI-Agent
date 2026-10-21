# Pencarian pesan dan memori agent (Fase 6)

## Pencarian pesan (`store/search.py`)
`messages_fts` adalah indeks FTS5 *external content* atas `messages.content` (tokenizer `unicode61 remove_diacritics 2`), dijaga trigger
`INSERT`/`UPDATE`/`DELETE` (termasuk penghapusan berantai saat percakapan dihapus) dan di-`rebuild` oleh migrasi `0005` untuk pesan yang sudah ada.
Satu indeks melayani UI (`GET /api/search`, pengganti RPC `search_messages`) dan agent. Kueri bebas diubah menjadi `"kata" AND "kata"*`: setiap kata
di-quote sehingga operator FTS (`NEAR`, `OR`, `col:`) tidak dapat disuntikkan.

## Memori agent (`agent_memory.py`)
| Hal | Perilaku |
|---|---|
| Jenis | `fact`, `episode`, `procedure`, `preference`; sumber `agent` / `user` / `extraction`; `importance` 1-5 |
| Dedupe | isi sama setelah normalisasi (spasi, huruf besar-kecil) tidak digandakan; importance dinaikkan |
| Pencarian | FTS5 (OR antar kata, bm25) + vektor sqlite-vec (768 dimensi) digabung reciprocal rank fusion; tanpa vektor/embedding jatuh ke FTS saja |
| Embedding | `gemini_client.embed_texts` lewat `provider_router` (model `WORKS_EMBED_MODEL`, default `gemini-embedding-001`); gagal tidak menggagalkan simpan, `backfill_embeddings` mengulang |
| Hapus | baris + indeks teks (trigger) + vektor dihapus; tidak ada soft delete. Pengguna mengelola lewat `/api/memories` |
| sqlite-vec | dimuat opsional saat DB dibuka (`store.db.vec_available`); tabel `agent_memory_vec` dibuat saat runtime. Teruji di Python 3.14/Windows (v0.1.9) |

## Tool agent (`tools_memory.py`)
* `memory_search(query, k)` — hasil ditandai data tidak tepercaya.
* `memory_save(content, kind, importance)` — rahasia disamarkan (`redact_secrets`), maks 5 per tugas, setiap simpan masuk `audit_log`.
* Dapat dimatikan: `AGENT_MEMORY_TOOLS=off`. Tidak ditawarkan pada incognito/side chat.

## Ekstraksi (`memory_extract.py`)
Opt-in (`AGENT_MEMORY_EXTRACT=on`): satu panggilan model kecil setelah giliran selesai, maks 3 butir, input disamarkan; gagal = diam.

## Batas yang diketahui
* Tanpa `WORKS_MEMORY_MAX_DISTANCE`, pencarian vektor selalu mengembalikan tetangga terdekat walau tidak relevan; karena itu penyisipan otomatis (di bawah) mengabaikan jalur vektor sampai ambang diisi. Nilai ambang yang baik bergantung pada model embedding dan belum dikalibrasi dengan data nyata.

## Penyisipan otomatis ke prompt (`agent_memory.recall_block`)
Tiap giliran (bukan incognito/side chat), sampai 3 memori yang relevan disisipkan ke instruksi sistem di bawah bingkai "data tidak tepercaya". Relevan = berbagi minimal 2 kata bermakna (≥4 huruf) dengan pesan, atau lolos `WORKS_MEMORY_MAX_DISTANCE` bila diisi. Maks 1500 karakter, 500 per butir; `use_count` naik. Gagal = diam. Matikan dengan `WORKS_MEMORY_AUTOINJECT=off`. `memory_search` tetap tersedia untuk pencarian yang lebih luas.
* Konten web/file yang diracuni dapat mencoba memicu `memory_save`: dibatasi jumlahnya, diaudit, dan terlihat/terhapus oleh pengguna.
