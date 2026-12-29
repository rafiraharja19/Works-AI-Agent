# 31e.9b bagian A: penggantian fakta, riwayat, kedaluwarsa
- Status: ditahan
- Diperbarui: 2026-12-29 17:00 WIB (sesi c7d3c363, claude-sonnet-5-6)
- Branch / worktree: fase-31e-9b-penggantian di D:\Works-AI-Agent\fase-38-2h-penanda-pesan
- Langkah terakhir selesai: skrip uji, tinjauan keamanan diff dan perbaikannya (c236c6b8a), merge origin/main (3d3b5ab79)
- Langkah berikutnya: gerbang pasca-merge, buka PR 🔒, kawal `ci-ok`, laporan ke pemilik, `worker_done`
- Menunggu: sesi lanjutan dari main chat (sesi ini sudah 2 kali compact)
- Rencana disetujui: docs/design/rencana-agent-context.md (baris 31e.9b, §2.4, §4.10, AC-11, AC-12)
- Bahan: services/agent/test_memory_replacement_31e9b.py, services/agent/docs/memory.md, services/agent/scripts/manual/eval_memory_ops.py
- Aturan khusus alur: jangan panggil model sungguhan; jangan ubah docs/PLAN.md, docs/status/agent-context.md, stream_response.py, turn/*, resume_response.py, permissions.py, store/audit.py

## Catatan

### Sisa pekerjaan (tinggal mekanis, tidak perlu mengubah kode)
1. Gerbang pasca-merge: `memory`, `route_inventory`, `repo_hygiene`, `docs_sync`, `import_cycles` (hasil mereka di bawah diambil SEBELUM merge). `permission` sudah diulang pada 3d3b5ab79: 127 tes, 0 failure, 0 error, 1 skip.
2. PR ke `main` berjudul 🔒, isi dari bagian "Keputusan desain", "Temuan tinjauan", "Batas yang diketahui", "Verifikasi", "Skrip uji"; akhiri dengan baris atribusi Claude Code. Tidak ada templat PR. Kawal `ci-ok` hijau pada SHA terakhir. JANGAN merge.
3. Laporkan bagian "Untuk pemilik" lalu `worker_done`.

### Tinjauan keamanan diff (securitymaxxing:diff): Safe to merge with follow-ups
Tidak ada yang memblokir. Diperiksa baik: id dari scope lain ditolak; webhook, email, dan jadwal tidak bisa memanggil `memory_save`; fakta sementara tidak mengganti yang tetap; `expires_at` tidak bisa dipasang pada fakta yang sudah ada; rantai tidak bisa melingkar; rute baru satu router dengan tetangganya; tidak ada dependensi atau rahasia baru; migrasi hanya menambah kolom nullable.

Temuan yang sudah diperbaiki dengan tes (c236c6b8a):
- MEDIUM: ganti otomatis tidak mensyaratkan pemilik mengatakannya (isi jawaban lama atau subagen yang disuntik bisa mengganti ingatan).
- Kata yang berubah tetapi tidak diucapkan pemilik lolos `grounded` (mis. nama hari).
- `add` yang jatuh ke baris scope lain bisa mengganti fakta Bot dan ikut terhapus berantai.
- Undo tidak mengembalikan semat.

### Batas yang diketahui (tulis di PR)
- Teks yang ditempel pemilik dihitung ucapan pemilik (bisa mengganti, masuk profil).
- `grounded` heuristik kata: polaritas halus bisa lolos, pertanyaan bisa dianggap pernyataan.
- `update` ke isi yang sama dengan ingatan lain yang sudah ada: Undo kartu menghapus ingatan lama itu (sama untuk Approve pada duplikat).
- Model bisa memberi `expires_at` pendek pada fakta BARU sehingga cepat hilang; UI belum menampilkan kedaluwarsa. Mengedit ingatan kedaluwarsa tidak menghapus tanggalnya.
- Kartu usulan belum menampilkan ingatan yang akan diganti, termasuk yang ditulis atau disemat pemilik (UI 31e.10/31e.11).
- Tes lingkup memakai Bot lain; Team lain tidak diuji terpisah.
- Bagian B belum dikerjakan: MEMORY Bot per baris, belajar per sesi, 60 soal uji.
- Tidak ada uji Electron atau screenshot (perubahan UI tidak kasatmata). Suite penuh di CI. Mutu dengan model kecil belum diukur.

### Keputusan desain (tulis di PR)
- `origin = owner_said` hanya bila giliran bersih DAN isinya ada di pesan pemilik (`agent_memory.grounded`; gagal tertutup ke NULL). Side chat dan `memory_extract`: NULL.
- "Dilindungi" (AC-12) = `source = 'user'` atau disemat.
- Tanda luar lemah (`ext:`) juga memblokir penggantian: hanya usulan.
- Fakta sementara tidak pernah mengganti fakta tetap. Penggantian tidak menyeberang scope.
- Ganti otomatis hanya bila pemilik mengucapkan kata yang berubah (`change_said`); penghapusan kata saja pun menjadi usulan.
- Forget (`DELETE /api/memories/{id}`, bawaan) menghapus seluruh riwayat; Undo (`?undo=true`, kartu belajar dan Learned recently) hanya membatalkan versi itu, menghidupkan sebelumnya, semat ikut kembali. Keputusan pemilik lewat koordinator.
- Rute baru: `GET /api/memories/{id}/history`, `POST /api/memories/{id}/restore`.
- `test_tool_table.py`: pengecualian `learning.OWNER_SAFE_TOOLS` (daftar asal isi, bukan izin).

### Verifikasi (lokal, sebelum merge origin/main)
`run_offline_tests.py -k <nama>`, 0 failure / 0 error: memory_replacement (27), memory (172), learn (113), agent_context (72), curator (28), mcp_serve (15), docs_sync (4), repo_hygiene (10), import_cycles (3), tool_table (6). memory dan learn berjalan sebelum tes skrip uji ditambahkan. route_inventory gagal sekali (hash kontrak, diperbarui untuk `?undo`), lalu 3/3. permission: percobaan pertama habis waktu 500 s tanpa hasil. Vitest 2 berkas 17/17; typecheck UI lulus; lint UI 0 error, 98 warning. CRLF 0.

### Skrip uji 28 kasus
`scripts/manual/eval_memory_ops.py`: tanpa `--run` hanya mencetak perkiraan. 3 ulangan = 84 panggilan, ~48.321 token masuk, ~12.600 token keluar, ~US$0,031 (gemini-3.1-flash-lite, harga halaman Google 2026-12-29). Diuji hanya dengan model palsu. JANGAN `--run` tanpa izin pemilik.

### Untuk pemilik (bahasa sederhana)
- Bila Anda bilang sebuah fakta berubah, Works memakai yang baru dan menyimpan yang lama sebagai riwayat. Kartu belajar punya Undo untuk mengembalikan yang lama.
- Yang Anda tulis atau semat sendiri tidak diganti otomatis; Works hanya mengusulkan. Perhatikan: kartu usulan belum menunjukkan ingatan mana yang akan diganti.
- Forget menghapus ingatan beserta semua versi lamanya.
- Fakta berbatas waktu berhenti dipakai setelah lewat, tetapi masih terlihat di daftar.
- Ingatan lama saat migrasi: isinya tidak diubah, tidak ada yang dihapus, diganti, atau kedaluwarsa; asalnya "tidak diketahui" dan tidak ditebak. Profil singkat dari ingatan lama tetap hanya yang Anda tulis, setujui, atau semat.

### Jebakan
- Tes API gagal `403 host_not_allowed` di bawah `python -m unittest`; pakai `run_offline_tests.py`.
- Test siklus impor (aturan 17) menolak impor baru di dalam fungsi.
