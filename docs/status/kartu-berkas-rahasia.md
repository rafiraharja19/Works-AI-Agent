# Status: kartu izin berkas rahasia untuk agen Works (PR 🔒)

**Keadaan (25 Desember 2026): sesi 2 selesai (tes dan inti), di-push ke `kartu-berkas-rahasia`, belum ada PR.**
Acuan: `docs/security-model.md` bagian "Berkas rahasia" dan "Batas yang diketahui".

## Keputusan koordinator (berlaku)

- Awalan `secret*` tetap (termasuk `secretKey.json`, `secretsauce.txt`); hanya nama berawalan `secretar` dikecualikan. Kedua jalur.
- Tugas `/bg` yang dimulai pemilik **mendapat** kartu (dijawab lewat Inbox). Ditolak tanpa kartu: jadwal, webhook, email,
  subagen, envelope, perangkat hanya-lihat, orang lain lewat kanal, dan Hard Stop.

## Yang sudah jadi

- `permissions.is_secret_filename` / `is_secret_path`: satu aturan nama untuk CLI dan Works (titik/spasi ekor, `:stream`, tujuan symlink).
- Kartu `secret_file_access` (sekali jalan, semua mode, tanpa "selalu izinkan") untuk `read_file`, `view_image`, `edit`,
  `apply_patch`, `move_files`, dan `run_shell` (pencocokan teks `cli_engine.permissions.secret_words`).
- `search_files` melewati isi berkas rahasia dan mengembalikan `skipped_secret_files`.
- `execute_code` lewat RPC mendapat galat `secret_file`.
- `move_files` / `apply_patch` yang butuh akses luar folder sekaligus berkas rahasia: ditolak `split_required`.
- Tes: `services/agent/test_secret_file_card.py`. Jalankan modul lewat `run_offline_tests.py -k <modul>`: `unittest` biasa
  membuat tes API gagal `403 host_not_allowed` karena env-nya berbeda.

## Batas yang diketahui

- `run_shell`: nama berkas yang dirakit saat perintah berjalan tidak terlihat (sama dengan mesin CLI).
- Kartu `edit` / `apply_patch` hanya menyebut nama, tanpa diff: pemilik tidak melihat perubahan yang disetujui.
- `write_file` tidak diubah (rancangan: tidak mengembalikan isi lama). Akibatnya menimpa `.env` mengikuti kartu tulis biasa,
  dan mode yang menjalankan tulisan tanpa kartu tetap begitu. **Perlu keputusan koordinator** bila ini harus berkartu juga.
- UI belum diperiksa di Electron.

## Sisa sesi 3

1. Sisa inventaris: `coding_agent`, `run_skill_script`, `run_tool`, `create_tool`, `create_skill`/`propose_skill` dan belajar dari
   jalur, `mcp_call`, unggah browser, ekspor; juga `open_file`, `dispatch_action`, `bot_item`. Buat dari `tool_registry`.
2. `docs/security-model.md` (termasuk batas `run_shell`) dan `services/agent/docs/tools-and-permissions.md`.
3. UI kartu bila perlu (label belajar `learning.py` hanya mengenal `outside_access`).
4. PR ke `main`, kawal `ci-ok`. Jangan merge; menunggu persetujuan pemilik.
