# Status: kartu izin berkas rahasia untuk agen Works (PR 🔒)

**Keadaan (25 Desember 2026): serah terima, belum ada kode.** Sesi mencapai batas 2 kali compact pada tahap inventaris dan desain.
Belum ada tes, belum ada perubahan selain berkas ini, belum ada PR. Basis: `5e4441b67` (sama dengan `origin/main` saat ditulis).

Tugas penuh ada di dispatch `task_d62c9fbe7ded`. Acuan: `docs/security-model.md` bagian "Berkas rahasia" dan "Batas yang diketahui".

## Dua hal yang perlu diputuskan sebelum menulis kode

1. **`secretary.txt`.** Daftar pola sekarang (`permissions.is_secret_filename`, `SECRET_FILE_PREFIXES`) memakai awalan `secret`,
   jadi `secretary.txt` dianggap rahasia. Tugas meminta berkas itu **tidak** berkartu, sekaligus meminta mesin CLI tidak berubah.
   **Rekomendasi:** `secret`/`secrets` hanya cocok bila diikuti karakter bukan huruf atau akhir nama. Berlaku untuk kedua jalur
   (tetap satu daftar); hanya membuang salah cocok seperti `secretary.txt`.
2. **Tugas latar `/bg`.** Kartunya bisa dijawab lewat Inbox, tetapi tugas memasukkan "latar" ke kasus yang ditolak.
   **Rekomendasi:** ikuti teks tugas, tolak pada run latar.

## Inventaris tool (dari membaca kode)

| Tool | Status | Alasan atau tindakan |
|---|---|---|
| `read_file` | Terkena | Mengembalikan isi. Kartu sekali jalan. |
| `search_files` | Terkena | Pemindaian isi (`tools_local.py` sekitar baris 573-588) harus melewati berkas rahasia dan mengembalikan jumlahnya. Tanpa kartu. |
| `view_image` | Terkena bila jalurnya bernama rahasia | Hanya gambar. |
| `edit`, `apply_patch` | Terkena | Pratinjau kartu berupa diff, dan galat `not_unique` menghitung kecocokan `old_text`. Keduanya membocorkan isi. |
| `run_shell` | Terkena | Pakai pencocokan teks `cli_engine/permissions.py::_mentions_secret` (batasnya sama). |
| `move_files` | Terkena | Mengganti nama `.env` menjadi nama biasa membuat bacaan berikutnya lolos. |
| `execute_code` | Terkena lewat RPC | `read_file`/`search_files` lewat gerbang yang sama. `_rpc_reply` sekarang mengubah kartu menjadi galat "di luar folder"; perlu pesan sendiri. |
| `send_message` | Aman | Sudah menolak berkas rahasia (`tools_send.py` sekitar baris 93). Tetap. |
| `list_dir` | Aman | Nama saja. |
| `write_file` | Aman | Tidak mengembalikan isi lama. Periksa pratinjau kartunya saat menulis tes. |
| `cleanup_temp_files` | Aman | Hanya menghapus berkas buatan tugas. |
| `read_shell_output`, `process_manage` | Aman | Keluaran perintah yang sudah lewat gerbang. |
| `web_extract`, `text_to_speech` | Aman | Tidak membaca berkas lokal berdasarkan isinya (URL dan teks). |
| memory, todo, schedule, plan, vault | Aman | Tidak membaca jalur berkas (belum diperiksa satu per satu). |

**Belum diperiksa:** `open_file`, `coding_agent`, `run_skill_script` dan skill, `run_tool`/`create_tool`, `create_skill`/`propose_skill`
dan belajar dari jalur, unggah berkas lewat browser, `mcp_call` ke server filesystem, `dispatch_action`, `bot_item`, ekspor dokumen.
Buat inventaris akhir dari `tool_registry`.

## Rancangan yang disarankan

- Satu normalisasi ejaan di `permissions.py` (`split(":")[0].rstrip(". ")`, nama dasar jalur mentah **dan** hasil realpath), dipakai
  jalur CLI dan jalur Works.
- Kartu pembungkus baru di `tools_local.py`, meniru `_outside_card`/`_run_outside` (izin ContextVar hanya untuk berkas itu dan
  panggilan itu). Nama harus beda dari tool "secret" yang sudah ada, misalnya `secret_file_access`.
- Daftarkan nama itu di `APPROVAL_TOOLS`, `NO_SESSION_TOOLS`, `HIDE_SESSION_OPTION`, `TIERS`, `side_chat_busy_folder_guard`, dan
  `_execute_approved`. `_execute_approved` menjalankan nama yang tidak dikenal sebagai shell, jadi cabangnya wajib eksplisit.
- Kebijakan Bot dan Plan mode harus memeriksa nama tool **dalam**, bukan pembungkusnya.
- Kartu tetap muncul di Full access, Auto, dan aturan izinkan. Blocklist, aturan tolak, folder terlindung, dan kebijakan Bot tetap menang.
- Satu kartu: hook "ask" pada panggilan rahasia menghasilkan kartu rahasia saja (`chat_pipeline/helpers.py::tool_has_own_approval`).
  Berkas rahasia di luar folder sudah ditolak `forbidden_reason`, jadi tidak ada kartu ganda dengan akses luar folder.
- Tolak tanpa kartu: subagen, jadwal/webhook/email/envelope, run latar (`background_runs.task_id`), perangkat web hanya-lihat dan
  pesan dari orang lain (`work_mode._view_only`, `_from_others`).

## Sisa pekerjaan

1. Putuskan dua hal di atas, lalu selesaikan inventaris.
2. Tulis tes yang gagal: tiap tool, tiap mode, tiap ejaan jalur, tanpa orang, kartu ditolak, kartu kedaluwarsa, dan contoh tanpa kartu
   (`environment.ts`, `keyboard.md`, `secretary.txt`). Pakai berkas tiruan dan `WORKS_DATA_DIR` sementara.
3. Implementasi.
4. Perbarui `docs/security-model.md` (termasuk batas pencocokan teks `run_shell` untuk loop Works) dan bila perlu
   `services/agent/docs/tools-and-permissions.md`.
5. Tes terfokus, PR ke `main`, kawal `ci-ok`. Jangan merge; menunggu persetujuan pemilik.
