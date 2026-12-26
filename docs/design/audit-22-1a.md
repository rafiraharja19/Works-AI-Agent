# Audit keamanan 22.1-a (gerbang asal memori)

Alat: `securitymaxxing:diff` + `securitymaxxing:llm`. Cakupan: `learning.py`, `learning_turn.py`, `memory_extract.py` (diff vs `main`), plus `tools_memory.py` (jalur tulis memori lain). Tanggal 2026-11-19.

## Hasil diff
- Tidak ada rute, dependensi, rahasia, atau default konfigurasi baru. Tidak ada kontrol yang dihapus; gerbang hanya menambah jalur `pending`.
- SQL baru (`untrusted_source_of_messages`) memakai placeholder terparameter; `source_kind` dari konstanta tertutup, label UI dari peta tetap (tanpa HTML dari data).
- Gagal baca `tool_activity` saat flush = dianggap bersumber luar (tutup-gagal).
- Urutan di `_auto_save_memory`: injeksi → duplikat → gerbang asal → penguatan parafrase. Teks luar tidak lagi menaikkan `importance` memori yang ada.
- **Verdikat: aman di-merge dengan tindak lanjut.**

## Tabel otoritas (jalur tulis memori)
| Jalur | Dampak | Dijaga oleh | Setelah 22.1-a |
|---|---|---|---|
| `learning.review_after_turn` | tulis `agent_memories` | gerbang asal | giliran luar → `pending` |
| `memory_extract.extract_and_store` / `extract_from_turns` (flush) | tulis `agent_memories` | gerbang asal | giliran luar → `pending` |
| tool `memory_save` (model memanggil sendiri, mode Thorough) | tulis `agent_memories` | batas 3/tugas, asal owner, audit | digerbang sejak `e733b18c7`: taint kuat → `pending` (T-1) |
| tool `about_me_update` | tulis dokumen About me | batas per tugas, asal owner | digerbang sejak `e733b18c7`: taint kuat → ditolak (T-1) |

## Temuan
- **T-1 (ditutup 35.9 B1, `e733b18c7`; sebelumnya sedang, tindak lanjut, di luar irisan):** `tools_memory.py` `memory_save` dan `about_me_update` tidak memeriksa `run_context.tainted_by()`. Pada giliran yang membaca web/browser, model yang terinjeksi bisa memanggil keduanya langsung, melewati gerbang. Perbaikan di kode: tolak (atau antrekan `pending`) bila `tainted_by()` terisi. Perlu keputusan pemilik (perilaku keamanan) dan sesi sendiri.
- **T-2 (rendah, celah diketahui):** trace hanya memuat nama tool. Bacaan di folder luar yang sudah diberi izin sesi (`remember_for_session`) tampil sebagai `read_file` biasa sehingga lolos; `view_image` atas berkas di folder kerja ikut tertahan (kelebihan gerbang). Perbaikan: `finalize.py` mencatat jenis sumber dari `response["source"]` (`file:`/`web:`) dan folder kerja. Dicatat di `security-model.md`.
- **T-3 (diterima, K-2):** MCP dan `coding_agent` tetap simpan otomatis. Dicatat di `security-model.md`.
- **T-4 (info):** nama tool pada `tool_activity` pesan yang di-resume untuk akses luar folder belum diverifikasi apakah `outside_access` atau `read_file`; bila `read_file`, jalur resume lolos seperti T-2.

## Kasus terburuk
Bila penyerang mengendalikan model sepenuhnya pada giliran yang membaca web: lewat jalur belajar/ekstraksi ia hanya bisa menaruh usulan di antrean `pending` yang harus disetujui pemilik; lewat `memory_save`/`about_me_update` (T-1, sebelum `e733b18c7`) ia bisa menulis memori/About me tanpa persetujuan, dibatasi 3 memori per tugas.

T-1 sudah ditutup di 35.9 B1 (`e733b18c7`). → Recommended next saat audit: sesi tindak lanjut T-1 (gerbang `memory_save`/`about_me_update` memakai `tainted_by()`), lalu `/securitymaxxing:fix`.
