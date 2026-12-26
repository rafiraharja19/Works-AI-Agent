# 31e.9c 🔒: profil singkat dan batas SOUL, MEMORY, catatan Team

Status: **kode selesai, belum ada PR** (serah terima kedua, batas 2 kali compact, 2026-12-26). Cabang `fase-31e-9c-batas-ingatan`, dari `origin/main` 718d63190, kode di 3272415fa (sudah di-push). Folder worktree: `D:\Works-AI-Agent\fase-38-2h-penanda-pesan`.

## Sisa pekerjaan
Butir 1 sampai 5 dari serah terima pertama selesai. Tinggal butir 6:
1. `securitymaxxing:diff` atas `git diff origin/main...HEAD` (wajib untuk aturan 13).
2. PR 🔒 ke `main`, isi PR memuat bagian "Untuk review keamanan" di bawah, kawal sampai `ci-ok` hijau pada SHA terakhir. Jangan merge; perlu review keamanan pemilik.

## Yang ada di cabang
- `agent_context/documents.py`: modul murni (tanpa DB). Batas MEMORY 800 token dan catatan Team 500, `soul_over_limit` (> 1.000, SOUL tetap utuh), profil (tetap 200, berjalan 14 hari 150). Aturan `profile.md` dan `memory-more.md`.
- `agent_memory.py`: semat (`pin`, `unpin`, `pinned_keys`) dan `profile()`. Migrasi `0093_memory_pins.sql`. `store/memory_pins.py` sudah dihapus.
- Profil hanya berisi: tersemat, ditulis pemilik, disetujui pemilik, atau disimpan sebelum percakapan asalnya membaca isi luar (`_read_outside_content`). Yang tidak bisa dibuktikan ditolak.
- Profil hanya mengisi `last_used_at`, tidak menambah `use_count`.
- `context_usage.py`: baris memori menghitung profil, catatan Team, dan MEMORY Bot yang dikirim.
- `untrusted.py`: tabel `UNTRUSTED_SOURCE_TOOLS` pindah ke sini (diimpor `learning.py`).
- Rekaman prompt: dua kasus baru, `build/memori-lewat-batas` dan `build/profil-singkat`. Kasus lama tidak berubah.
- Dokumen `services/agent/docs/` (peta kode, database, memory) dan aturan 13 (sebagian) sudah diperbarui.

## Verifikasi terakhir (`run_offline_tests.py -k <pola>`), semua 0 gagal
`docs_sync` 4, `repo_hygiene` 10, `agent_context` 46, `learning_agresif_21_5` 20, `belajar_sisa_21_7_7` 13, `bot_upkeep` 13, `route_inventory` 3, `b3_data` 26, `prompt_layers` 17, `memory_recall` 7, `memory_curator` 28, `bot_memory_isolation` 12, `migration_upgrade` 20, `learning_pipeline_21_5` 23, `import_cycles` 3, `tool_table` 6, `conversation_summary` 24. Suite penuh tidak dijalankan (diserahkan ke CI). Tidak ada UI, jadi tidak ada screenshot.

Bukti pada kode lama (nama baru dialias ke kode 42e8948b5): 7 tes perilaku gagal (4 saring asal, `use_count`, 2 `context_usage`). Tes lingkup embedding, `WORKS_MEMORY_MAX_DISTANCE=off`, "ingatan sebelum membaca tetap masuk", dan "tertahan lalu disetujui" lulus juga pada kode lama (penjaga).

Ukuran MEMORY + catatan Team pada Bot penuh: 8379 token sebelum, 1294 sesudah.

## Keputusan koordinator (run_07d0ad7c8e91)
Semat hanya fungsi store. Profil hanya ingatan yang sudah berlaku dan asalnya pemilik atau disetujui; yang stale tidak masuk kecuali disemat. MEMORY dipotong hanya bila `memory_search` bisa menemukan sisanya. Aturan 13 sebagian, sisa tombol semat 31e.11.

## Untuk review keamanan (masukkan ke PR)
- Baris MEMORY Bot dan catatan Team yang dicari lewat makna dikirim ke penyedia embedding yang sama dengan ingatan biasa (disamarkan dulu, hanya baris Bot atau Team itu sendiri). `WORKS_MEMORY_MAX_DISTANCE=off` mematikannya. **Mode "lokal saja" tidak ada** di backend, UI, maupun dokumen.
- Tidak masuk profil walau sah (tetap bisa dicari): `memory_save` yang disetujui lewat kartu pada giliran ternoda, ingatan dari percakapan yang dihapus, percakapan engine CLI, atau tanpa percakapan, dan baris otomatis lama yang asalnya tidak bisa dibuktikan.
- Celah: berkas unduhan yang dibaca lewat `read_file` tidak terlihat di jejak. Bila percakapan diputar balik dan pesan yang lebih baru tersisa, bukti isi luar bisa sudah hilang.
- Kurator: ingatan dengan `use_count >= PROMOTE_USES` terus dipromosikan karena profil menyegarkan `last_used_at`.
- Menyunting baris tersemat menghilangkan sematnya (31e.10 harus menampilkannya). Semat belum punya UI.
- Gabungan kurator yang menghapus ingatan tersemat ikut menghapus sematnya (perlu persetujuan pemilik).
- Tambahan di luar daftar: `bot_upkeep.py` tidak menulis ulang baris tersemat.

## Yang dirasakan pemilik
Bot dengan catatan panjang hanya mengirim bagian yang paling terkait dengan pesan, ditambah yang disemat. Sisanya tetap tersimpan dan dicari Bot saat perlu. Catatan yang masih muat dikirim seperti sebelumnya.
