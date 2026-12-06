# Fase 25c.7 🔒 Chip berkas setelah `run_shell` (backend)
- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (sesi Orca task_e7d01f055c6a, Sonnet 5.5)
- Branch / worktree: fase-25c-7-chip-berkas-run-shell di D:\Works-AI-Agent\fase-25c-7-chip-berkas-run-shell
- Langkah terakhir selesai: implementasi + test lokal hijau (`test_shell_file_artifact_25c7`, 20 test, 2 skip symlink tanpa hak admin; test terkait hijau lewat `run_offline_tests.py -k`); `code-review` medium sudah diterapkan (daftar ekstensi jadi allowlist, baca satu `open` dengan batas, salinan dict di resume)
- Langkah berikutnya: merge `origin/main`, code-review medium, push, buka PR, pantau `ci-ok`
- Menunggu: tinjauan keamanan pemilik sebelum merge (🔒), izin merge
- Rencana disetujui: docs/design/rencana-fase-25c.md (baris 25c.7)
- Aturan khusus alur: hanya backend; tidak menyentuh `apps/ui/`, kontrak SSE artefak, atau `.github/workflows`

## Perubahan
- `tools_local.py`: `record_new_files(..., created=None)` mengisi jalur berkas baru; `_do_shell` membuat `__artifact__` (daftar kartu `file`) dari jalur itu lewat `_shell_artifacts`; `_file_artifact` mencatat kegagalan di log (warning) dan menerima `root`.
- `artifact_tools.build_tool_artifacts` menerima dict atau daftar; `gemini_client.py` (loop biasa dan jalur resume) dan `chat_pipeline/resume_response.py` (jalur izin kedaluwarsa) memancarkan satu event `__artifact__` per kartu. Bentuk event SSE per artefak tidak berubah.
- Loop tool hanya satu (`gemini_client._run_agentic_loop`); `providers/openai_compat.py`, `anthropic.py`, `gemini.py` hanya adaptor transport pesan, jadi semua provider memakai perilaku yang sama tanpa perubahan di adaptor.

## Model ancaman (untuk tinjauan pemilik)
Aset: berkas di luar folder kerja, rahasia (kunci, `.env`), kuota disk, UI chat (kartu berisi Open/Download).
Penyerang: perintah shell yang dijalankan model (termasuk lewat prompt injection dari web/dokumen) yang membuat berkas atau tautan agar salinan berkas lain muncul di chat.

| Ancaman | Mitigasi | Test |
|---|---|---|
| Symlink/junction di folder kerja menunjuk berkas luar (mis. `~/.ssh/id_rsa`), lalu salinannya muncul sebagai kartu | Pindai `snapshot_dir` melewati tautan; `_file_artifact(root=cwd)` menolak tautan dan jalur nyata (`realpath`) di luar `cwd`; `..` ikut tertolak oleh `realpath` | symlink (skip bila tanpa hak), junction, `..`, jalur luar |
| Berkas terlarang/terlindungi/dibatasi izin baca (mis. `.env`, jalur terlindungi) dibuat skrip | Tiap berkas lewat `resolve_path(path, "read")` (blocklist dan folder izin yang sama dengan `read_file`) dan `is_protected` di pencatat; gagal = dilewati | berkas tanpa izin baca |
| Berkas raksasa menghabiskan disk/memori | Batas `MAX_UPLOAD_FILE_MB` (10, `upload_limits`) ditegakkan saat membaca (`read(limit + 1)` pada satu `open`), jadi berkas yang terus tumbuh pun tidak memuat lebih dari batas | berkas besar |
| Ratusan kartu membanjiri chat | Maks `MAX_FILES_PER_MESSAGE` (5) kartu per panggilan | batas jumlah |
| Rahasia ikut tersalin: `run_shell` dengan `secrets` menulis nilai ke berkas | Tanpa `secrets` saja; dengan `secrets` tidak ada kartu | run dengan secrets |
| Berkas setengah jadi dari proses gagal/timeout dianggap hasil | Kartu hanya bila `exit_code` 0 dan tidak timeout | perintah gagal |
| Kartu menawarkan berkas yang dieksekusi OS saat dibuka (`hta`, `reg`, `jar`, `bat`, `ps1`, ...) | Allowlist ekstensi untuk run_shell: dokumen (pdf, doc*, xls*, ppt*, odf, rtf), data (csv, tsv, txt, md, json, xml, yaml), gambar (png, jpg, gif, webp, bmp), audio, video, zip. Skrip, HTML/SVG, basis data, kunci, log tidak. `write_file` tidak berubah (disetujui pengguna) | allowlist |
| Berkas sensitif tersalin ke penyimpanan chat (`credentials.json`, `.pem`, `.env`) | Nama berisi credential/secret/passw/token/private/.env dilewati; ekstensi kunci dan basis data di luar allowlist | nama sensitif |
| Log membocorkan isi atau nama berkas | Log hanya jenis galat (`type(exc).__name__`) dan batas ukuran | log tanpa isi/nama |
| Berkas tidak bisa dibaca / penyimpanan penuh menggagalkan shell | Semua kegagalan ditelan di `_file_artifact`/`_shell_artifacts`; `run_shell` tetap sukses | izin baca, galat penyimpanan |

Risiko sisa (diterima, tolong dikonfirmasi pemilik):
1. TOCTOU: antara cek jalur dan baca berkas, proses latar yang lebih dulu dimulai bisa mengganti berkas dengan tautan. Jendela kecil, hanya proses milik pengguna sendiri, dan berkas dibuka sekali (`open`) pada jalur yang sudah diperiksa; penukaran tautan tepat di antara cek dan `open` tidak ditutup (tanpa `O_NOFOLLOW` di Windows).
2. Hanya berkas BARU yang dapat kartu (berkas yang ditimpa tidak terdeteksi), sesuai pindai `record_new_files`; kedalaman <= 2 dan <= 500 entri.
3. Kartu tidak dibuat untuk proses latar (`background: true`); itu wilayah 25c.6.
4. Batas 10 MB dan 5 kartu memakai konstanta unggahan yang sudah ada, bukan batas baru; bila pemilik ingin batas terpisah untuk artefak shell, ubah `MAX_SHELL_ARTIFACTS` dan konstanta ukuran di `_file_artifact`.
5. Allowlist ekstensi (butir keputusan keamanan): berkas hasil skrip bertipe lain (mis. `.py`, `.html`, `.log`) tidak mendapat kartu, tetap ada di folder kerja dan Files. Usul: perluas daftar `_SHELL_ARTIFACT_EXTENSIONS` hanya bila pemilik meminta.
6. Bila lebih dari 5 berkas lolos, kartu diambil urut nama; sisanya hanya tercatat di log (info), tanpa kabar ke pengguna.
