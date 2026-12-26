# 31e.9c 🔒: profil singkat dan batas SOUL, MEMORY, catatan Team

Status: **PR terbuka, menunggu review keamanan pemilik** (2026-12-26). Cabang `fase-31e-9c-batas-ingatan`, dari `origin/main` 718d63190. Folder worktree: `D:\Works-AI-Agent\fase-38-2h-penanda-pesan`.

## Sisa pekerjaan
`securitymaxxing:diff` selesai; dua celah profil diperbaiki (giliran tanpa balasan tersimpan, `run_skill_script` dan `run_tool`). Temuan yang belum diperbaiki ada di isi PR dan menunggu keputusan pemilik. Jangan merge.

## Serah terima sesi 4 (tugas dari koordinator, belum ada perubahan kode)
Sesi berhenti karena batas 2 kali compact. HEAD kode 67ffd0a94 (`ci-ok` hijau, PR #1186, sudah didorong). Kerjakan di PR yang sama, jangan merge.

Tugas apa adanya:
1. Temuan Sedang: balik menjadi gagal tertutup, khusus profil. Ingatan yang disimpan Works sendiri hanya boleh masuk profil bila percakapannya, sampai ingatan itu disimpan, tidak memakai tool apa pun di luar daftar pendek yang keluarannya pasti bukan isi luar (mis. `calculate`, `todo`, pengingat milik sendiri, `memory_save`) dan tidak memuat lampiran. Shell, `execute_code`, proses, `read_file`, `session_search`, `memory_search`, skrip skill, tool MCP, dan tool tak dikenal membuat ingatan sesudahnya tidak masuk profil. Daftar pendek berupa kolom atau tanda di `tool_registry.py` (aturan 7). Ingatan tetap tersimpan dan bisa dicari; yang ditulis, disetujui, atau disemat pemilik tetap masuk. `UNTRUSTED_SOURCE_TOOLS` untuk keperluan lain tidak diubah.
2. Temuan Rendah: ukur waktu `profile()` per giliran dengan 2.000 ingatan dan 200 percakapan panjang. Bila di atas 20 ms, periksa asal hanya untuk calon yang muat di batas token, atau simpan hasil sekali per percakapan. Laporkan angkanya.
3. Ingatan impor agen yang tersimpan sebagai tulisan pemilik: laporkan jalurnya dan apakah pemilik memang menyetujui impor itu. Jangan diubah.
4. Tes dulu (harus gagal), push, kawal `ci-ok` hijau, perbarui bagian "Review keamanan" di badan PR.

Rancangan butir 1:
- Tanda baru di baris `tool_registry.py` (mis. `clean_output`), dibaca lewat `tool_registry.marked()`: `calculate`, `define_calculation`, `todo`, `memory_save`, `about_me_update`, `ask_user_question`, `create/update/complete/delete_personal_reminder`, `render_*` (diperluas dengan `RENDER_TOOL_NAMES`). `list_personal_reminders` dan `get_personal_reminder` tidak ikut karena kode menandai keluarannya tak tepercaya (`untrusted.mark`); sebutkan di laporan.
- Entri jejak steer (`name` dan `kind` = `steer`) diizinkan (teks pemilik).
- `_read_outside_content` di `agent_memory.py`: `_OUTSIDE_TOOLS` dengan `IN` menjadi daftar izin dengan `NOT IN`; klausa `kind` mcp/browser/fetch dan `__` jadi tercakup. Pemeriksaan `engine_id`, `origin`, `web_sources`, `<untrusted_web_content`, dan giliran tanpa balasan tetap.
- Tambah syarat kotor: `messages.attachments` tidak kosong; `tool_activity` berisi >= 100 entri (`MAX_ACTIVITIES` memotong yang sesudahnya).
- Hapus komentar `shortcut:` soal `read_file` di docstring, perbarui `services/agent/docs/memory.md` ("Batas yang selalu dikirim").

Celah lain yang terlihat saat membaca kode (belum dibuktikan dengan tes):
- Fork percakapan (`conversations.py`, sekitar baris 245-270) menyalin pesan tanpa `tool_activity` dan `origin`, sehingga tampak bersih. Usul: percakapan dengan `forked_from_id` dianggap tidak terbukti.
- Side chat menyimpan giliran di `side_chats.messages`, bukan `messages`. Belum ditemukan larangan `memory_save` di side chat, dan `conversation_id`-nya percakapan utama. Usul: terapkan aturan yang sama pada entri `side_chats.messages`. Sisa risiko: tab side chat yang dihapus menghilangkan jejak; menutupnya butuh kolom baru (perubahan skema, tanya lewat `ask`). Jangan mengosongkan `conversation_id`, karena lingkup Bot dan Team bergantung padanya.
- `file_url` dan `file_references` (`chat_pipeline/stream_response.py`, sekitar baris 1562-1600) tampaknya tidak mencatat `attachments`. Periksa, lalu tutup atau laporkan.
- Alat tertunda sebelum jeda persetujuan ikut tersimpan (`resume_response.py` menyambung `earlier_activity`), jadi aman.

Butir 2: `documents.profile_block` sekarang memanggil `allowed` untuk semua calon sebelum dipangkas. Panggil hanya saat baris akan muat di `_within`, dan ingat hasil per percakapan dalam satu panggilan. Skrip ukur ditaruh di scratchpad dengan `WORKS_DATA_DIR` sementara.

Butir 3: jalur yang diketahui `services/agent/agent_import.py:229` (`agent_memory.add(..., source="user", importance=3)`, pemecahan isi sekitar baris 178-180). Alur persetujuan di router dan UI belum diperiksa.

Tes baru masuk `services/agent/test_agent_context_documents.py` (kelas `ProfileOriginTests`). Menjalankan: dari `services/agent`, `run_offline_tests.py -k <pola>` (hanya `-k` terakhir yang berlaku).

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
