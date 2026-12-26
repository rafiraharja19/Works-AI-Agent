# 31e.9c 🔒: profil singkat dan batas SOUL, MEMORY, catatan Team

Status: **PR terbuka, menunggu review keamanan pemilik** (2026-12-26). Cabang `fase-31e-9c-batas-ingatan`, dari `origin/main` 718d63190. Folder worktree: `D:\Works-AI-Agent\fase-38-2h-penanda-pesan`.

## Sisa pekerjaan
Menunggu review keamanan pemilik di PR #1186. Jangan merge.

## Sesi 5: syarat masuk profil disederhanakan (keputusan koordinator, menggantikan "gagal tertutup")
- Profil hanya berisi ingatan yang disemat, ditulis pemilik (`source='user'`), atau usulan yang disetujui pemilik (`approved` tanpa `result.auto`). Simpanan Works sendiri (`memory_save`, ekstraksi, persetujuan otomatis) tidak pernah masuk; tetap tersimpan, disisipkan bila relevan, dan bisa dicari.
- Dihapus: `_read_outside_content`, `_OUTSIDE_TOOLS`, dan pemindahan `UNTRUSTED_SOURCE_TOOLS` (`learning.py`, `untrusted.py`, `test_tool_table.py` kembali seperti `main`).
- `run_skill_script`/`run_tool` tidak dipertahankan: hasilnya hanya menandai taint lemah `ext:`, yang tidak dibaca `memory_save` maupun ekstraksi (`tainted_by()`). Perbaikan itu hanya melayani penelusuran profil.
- Ditambahkan: teks yang ditulis ulang atau disunting pemilik menjadi `source='user'`. Mengubah penting saja tidak.
- Impor agen (`agent_import.py`, `approve`): pemilik menyetujui per butir di Settings (tombol `Approve`), jadi dihitung disetujui. Butir impor disimpan sebagai fakta penting 3, sehingga baru masuk profil bila pentingnya dinaikkan atau disemat. Pratinjau butir dipotong 4 baris (`developer-section.tsx`, `line-clamp-4`): pemilik bisa menyetujui teks yang tidak terlihat seluruhnya. Tidak diubah (UI).
- Waktu `profile()`, 2.000 ingatan, 200 percakapan, 500 persetujuan, database berkas, 30 panggilan: median 9,8 ms tanpa `touch`, 10,1 ms dengan `touch`; maksimum 82 ms (satu panggilan dingin), 14 ms.
- Catatan 31e.9b (asal dicatat saat disimpan) ada di `docs/design/rencana-agent-context.md` §4.10.

## Yang ada di cabang
- `agent_context/documents.py`: modul murni (tanpa DB). Batas MEMORY 800 token dan catatan Team 500, `soul_over_limit` (> 1.000, SOUL tetap utuh), profil (tetap 200, berjalan 14 hari 150). Aturan `profile.md` dan `memory-more.md`.
- `agent_memory.py`: semat (`pin`, `unpin`, `pinned_keys`), `profile()`, dan tanda tulisan pemilik di `add`/`update`. Migrasi `0093_memory_pins.sql`. `store/memory_pins.py` sudah dihapus.
- Profil hanya berisi: tersemat, ditulis pemilik, atau disetujui pemilik.
- Profil hanya mengisi `last_used_at`, tidak menambah `use_count`.
- `context_usage.py`: baris memori menghitung profil, catatan Team, dan MEMORY Bot yang dikirim.
- Rekaman prompt: dua kasus baru, `build/memori-lewat-batas` dan `build/profil-singkat`. Kasus lama tidak berubah.
- Dokumen `services/agent/docs/` (peta kode, database, memory) dan aturan 13 (sebagian) sudah diperbarui.

## Verifikasi terakhir (`run_offline_tests.py -k <pola>`), semua 0 gagal
`agent_context` 47, `docs_sync` 4, `repo_hygiene` 10, `tool_table` 6, `learning` 86, `memory` 146, `bot_` 159, `migration_upgrade` 20, `import_cycles` 3, `route_inventory` 3, `b3_data` 26, `prompt_layers` 17, `conversation_summary` 24, `agent_import` 21 (1 dilewati). Suite penuh diserahkan ke CI. Tidak ada UI, jadi tidak ada screenshot.

Tes baru pada kode sesi 4: 3 gagal (simpanan Works masuk profil; tulisan pemilik atas teks yang sama tidak masuk; hasil impor).

Ukuran MEMORY + catatan Team pada Bot penuh: 8379 token sebelum, 1294 sesudah.

## Keputusan koordinator (run_07d0ad7c8e91)
Semat hanya fungsi store. Profil hanya ingatan yang sudah berlaku dan asalnya pemilik atau disetujui; yang stale tidak masuk kecuali disemat. MEMORY dipotong hanya bila `memory_search` bisa menemukan sisanya. Aturan 13 sebagian, sisa tombol semat 31e.11.

## Untuk review keamanan (masukkan ke PR)
- Baris MEMORY Bot dan catatan Team yang dicari lewat makna dikirim ke penyedia embedding yang sama dengan ingatan biasa (disamarkan dulu, hanya baris Bot atau Team itu sendiri). `WORKS_MEMORY_MAX_DISTANCE=off` mematikannya. **Mode "lokal saja" tidak ada** di backend, UI, maupun dokumen.
- Tidak masuk profil walau sah (tetap bisa dicari): semua simpanan Works sendiri, termasuk `memory_save` yang disetujui lewat kartu pada giliran ternoda, sampai 31e.9b mencatat asal.
- Pratinjau impor agen dipotong 4 baris (lihat sesi 5).
- Kurator: ingatan dengan `use_count >= PROMOTE_USES` terus dipromosikan karena profil menyegarkan `last_used_at`.
- Menyunting baris tersemat menghilangkan sematnya (31e.10 harus menampilkannya). Semat belum punya UI.
- Gabungan kurator yang menghapus ingatan tersemat ikut menghapus sematnya (perlu persetujuan pemilik).
- Tambahan di luar daftar: `bot_upkeep.py` tidak menulis ulang baris tersemat.

## Yang dirasakan pemilik
Bot dengan catatan panjang hanya mengirim bagian yang paling terkait dengan pesan, ditambah yang disemat. Sisanya tetap tersimpan dan dicari Bot saat perlu. Catatan yang masih muat dikirim seperti sebelumnya.
