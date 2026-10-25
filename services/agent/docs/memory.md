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
* `session_search(query, limit, include_current)` (15.4-a, `session_search.py`) — mencari di percakapan LAMA: pesan (FTS5 `messages_fts`, kata di-quote sehingga operator FTS tidak bisa disuntikkan) dan ringkasan percakapan (LIKE per kata, `%` dan `_` di-escape). Percakapan saat ini dikecualikan kecuali `include_current=true`. Hasil per percakapan: judul, `archived`, maks 2 cuplikan pesan, dan cuplikan ringkasan; cuplikan dan judul disamarkan dari rahasia, dipotong 300 karakter, maks 10 percakapan, ditandai data tidak tepercaya. Audit mencatat jumlah hasil, bukan kata kunci. Termasuk grup tool memori (`AGENT_MEMORY_TOOLS`) dan katalog subagent (bertanda membaca data lokal).
* **Belajar latar (15.4-b, `learning.py`, mati bawaan):** setelah giliran di percakapan tersimpan yang (a) memakai >= 5 langkah tool, (b) dibuka dengan koreksi dari pengguna ("bukan itu", "salah", "actually...") atau (c) mengalami galat tool lalu berhasil dengan tool yang sama, satu panggilan model kecil (peran `light`, bila tidak diatur `gemini-3.1-flash-lite`) meninjau ringkasan giliran: pesan pengguna, jawaban, dan NAMA tool dengan hasil ok/galat (tanpa keluaran tool, rahasia disamarkan; ditandai data tidak tepercaya). Ia memakai satu jatah `learning_quota` (bawaan 20/hari); jatah habis = berhenti tanpa galat dan tanpa memanggil model. Keluaran (skema Pydantic) menjadi paling banyak 2 usulan memori dan 1 calon skill di `learning_proposals` berstatus `pending` (maks 20 menunggu; duplikat, memori yang sudah ada, dan skill yang sudah ada/mirip dibuang). **Tidak ada yang berjalan otomatis:** menyetujui memori menyimpannya (sumber `extraction`); menyetujui skill hanya membuat PERMINTAAN ke antrean supervisor (gerbang, penilai, dan persetujuan pengguna lagi). Kartu "Learning suggestions" ada di Settings > Approvals & safety.
* **`/learn <folder|URL>` (15.4-d, `learn.py`):** perintah composer (bukan pesan) yang membaca satu sumber dan mengusulkan SATU skill ke antrean usulan yang sama dengan 15.4-b. Folder harus berada di folder yang diizinkan; maks 30 berkas teks / 40.000 karakter, `.env*`/kunci/symlink/biner/`.git`/`node_modules` dilewati, rahasia disamarkan. Teks (folder maupun halaman web) dipindai `injection_scan.injection_lines`; ada pola injeksi = seluruh sumber ditolak sebelum model dipanggil. Menyetujui usulan hanya membuat permintaan ke antrean supervisor (gerbang, penilai, persetujuan lagi).
* **Curator mingguan (15.4-c, `memory_curator.py`, hidup bawaan):** tiap 15 menit `main._curator_loop` memeriksa apakah sudah 7 hari sejak run terakhir, aplikasi idle >= 10 menit (`activity.py`), dan tidak ada tugas chat berjalan. Hanya memori sumber `agent`/`extraction` berpenting < 5 yang diumurkan: tak dipakai 14 hari → `stale`, 30 hari → `archived` (tidak ikut pencarian/recall, tidak dihapus). Memori buatan pengguna dan berpenting 5 tidak pernah disentuh. Memori basi yang dipakai lagi kembali `active`; pengguna bisa memulihkan lewat tab Memory (Restore) atau membatalkan satu run (snapshot). Duplikat (Jaccard >= 0.7, jenis sama) hanya diusulkan; penggabungan butuh persetujuan di Settings > Data > Memory upkeep.
* **Dokumen pribadi (15.4-e, `personal.py`, Settings > Personal):** *About me* (maks 2000 karakter; catatan tentang pengguna) dan *Persona* (maks 1500; gaya jawab) disuntik ke system prompt lewat `capabilities.personal_block` (kosong = tidak ada blok; tidak di incognito/side chat). Persona ditandai tidak mengalahkan aturan keselamatan, persetujuan, atau permintaan saat ini; About me ditandai data, bukan perintah. Agent hanya boleh mengubah About me (tool `about_me_update`, `add`/`replace`, maks 3 per tugas, rahasia disamarkan, pola injeksi `injection_scan` ditolak); Persona hanya pengguna. Setiap perubahan = satu versi (50 terakhir) dengan selisih terhadap versi sebelumnya; pengguna dapat mengembalikan versi mana pun.
* `memory_save(content, kind, importance)` — rahasia disamarkan (`redact_secrets`), maks 5 per tugas, setiap simpan masuk `audit_log`.
* Dapat dimatikan: `AGENT_MEMORY_TOOLS=off`. Tidak ditawarkan pada incognito/side chat.

## Ekstraksi (`memory_extract.py`)
Opt-in (`AGENT_MEMORY_EXTRACT=on`): satu panggilan model kecil setelah giliran selesai, maks 3 butir, input disamarkan; gagal = diam.

## Batas yang diketahui
* Ambang jarak vektor bawaan 0.5, dikalibrasi 2026-10-21 dengan embedding nyata (`gemini-embedding-001`, 4 memori): kueri terkait memberi jarak terdekat 0.32-0.47, kueri tidak terkait 0.54-0.56. Sampel kecil; kalibrasi ulang bila model embedding diganti (`WORKS_MEMORY_MAX_DISTANCE`, `off` = tanpa batas). Kata pendek (<3 huruf) diabaikan di jalur teks karena mencocokkan hampir semua memori.

## Penyisipan otomatis ke prompt (`agent_memory.recall_block`)
Tiap giliran (bukan incognito/side chat), sampai 3 memori yang relevan disisipkan ke instruksi sistem di bawah bingkai "data tidak tepercaya". Relevan = berbagi minimal 2 kata bermakna (≥4 huruf) dengan pesan, atau lolos ambang jarak vektor. Maks 1500 karakter, 500 per butir; `use_count` naik. Gagal = diam. Matikan dengan `WORKS_MEMORY_AUTOINJECT=off`. `memory_search` tetap tersedia untuk pencarian yang lebih luas.
* Konten web/file yang diracuni dapat mencoba memicu `memory_save`: dibatasi jumlahnya, diaudit, dan terlihat/terhapus oleh pengguna.
