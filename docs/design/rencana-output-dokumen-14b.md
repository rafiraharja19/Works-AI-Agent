# Rencana: tutup sisa revisi audit 14b (side-chat dan kartu Output)

## Context
Revisi audit 14b sudah merge (sampai PR 266). Masih ada dua hal sebelum gerbang §3.6 dibuka:
1. **Regresi `side-chat-interaksi` 17/19** (dari R8) dinyatakan diperbaiki di PR 266, tetapi lulusnya baru menurut laporan sesi. Belum ada bukti sapuan di `main` setelah 266. PR 267 (dokumen yang mencatat perbaikan itu) belum merge.
2. **Kartu Output** (R8) hanya menampilkan gambar dan audio. Dokumen buatan agen belum tampil.

Hasil penelusuran: tabel `checkpoints` sudah mencatat setiap berkas yang ditulis, diedit, atau dipindah agen per percakapan, dan `GET /api/checkpoints` sudah mengembalikannya ke klien (dipakai kartu Changes). Ada dua celah:
- Berkas buatan `run_shell`, `execute_code`, `run_skill_script`, dan MCP tidak tercatat.
- Berkas itu belum bisa dibuka dari Works, karena `/api/files` hanya melayani `ai-generated/` dan `chat-uploads/`.

Keputusan pemilik (2026-11-05):
- **Membuka berkas ditunda ke 14b.20 Folder kerja.** Sekarang hanya daftar: nama dan jalur.
- **Celah shell ditutup sekarang:** backend memindai berkas baru di folder kerja setelah alat shell dan skrip berjalan, lalu mencatatnya ke `checkpoints`.

## Irisan
Setiap irisan berjalan di sesi worktree sendiri, bercabang dari `main`, dan berhenti di PR. Merge hanya dengan izin pemilik (`--merge`).

| Irisan | Isi | Berkas utama | Model | Gerbang (kriteria selesai) |
|---|---|---|---|---|
| **V1** Verifikasi side-chat | Setelah PR 267 merge: jalankan `test:side-chat-interaksi` di `main` terbaru, terang dan gelap, lebar 1280 dan 1600, diulang 3 kali. Bila lulus, tambahkan hasilnya ke `komparasi/fix-r8-side-chat.md`. Bila gagal, berhenti dan laporkan dengan bukti; jangan memperbaiki. | `docs/status/komparasi/fix-r8-side-chat.md` | Haiku medium | 3 dari 3 putaran lulus penuh, termasuk "Send to main chat" dan muat ulang tab ≥ 3 |
| **O1** Backend: catat berkas baru dari shell dan skrip | Sebelum `run_shell`, `execute_code`, dan `run_skill_script` berjalan, ambil snapshot nama dan mtime berkas di cwd alat (`permissions.resolve_cwd`), dangkal dan dibatasi. Sesudahnya, catat berkas baru ke `checkpoints` dengan `existed=0` lewat fungsi pencatat yang sudah ada (`store/checkpoints.py`). Ikuti pola `tools_local.py:966`. MCP tidak termasuk karena tidak punya cwd. | `services/agent/tools_local.py`, `store/checkpoints.py` (bila perlu helper), tes backend | Sonnet high | Tes: skrip yang membuat `out.docx` di cwd menghasilkan baris checkpoint `existed=0`. Folder besar terpotong batas (tanpa macet). Folder di luar folder izin tidak dipindai. Suite penuh 0 gagal. |
| **O2** UI: dokumen di kartu Output | `OutputCard` memakai `useQuery(["checkpoints", conversationId], checkpointsApi.list)`. Kunci query itu sudah dipakai kartu Changes, jadi tidak ada request baru. Ambil `turns[].files` dengan `existed === false`, dedupe per `path`, lalu tampilkan nama berkas dan jalur dengan tooltip. **Tanpa tombol buka** (ditunda ke 14b.20). Gambar dan audio tetap tampil seperti sekarang. | `components/inspector/output-card.tsx`, tes | Sonnet medium | `output-card.test.tsx` diperluas: berkas `existed=false` tampil, berkas yang hanya diedit tidak tampil, tanpa duplikat, kartu tetap tersembunyi bila kosong. Skenario Electron singkat terang dan gelap. |

### Batas dan pengaman O1 (wajib di brief)
- Pindai hanya cwd alat, kedalaman maksimum 2. Maksimum 500 entri dan 50 berkas baru per pemanggilan. Lewati `node_modules`, `.git`, `.venv`, `__pycache__`.
- Hanya folder yang diizinkan (`permissions`). Jangan memindai di luarnya.
- Kegagalan pindai tidak boleh menggagalkan alat; cukup catat log peringatan.
- **Efek pada Roll back:** baris `existed=0` artinya Roll back akan **menghapus** berkas buatan shell itu, sama seperti berkas dari `write_file` sekarang. Ini perubahan perilaku. Laporkan di PR dan minta konfirmasi pemilik sebelum merge.
- Tanpa migrasi. Bila ternyata butuh migrasi, berhenti dan tanya.

## Urutan
1. Merge PR 267 (dokumen; menunggu izin pemilik).
2. Bersamaan: **V1**, **O1**, **O2**. Berkasnya terpisah: dokumen, backend, satu komponen UI. O2 sudah bisa menampilkan berkas `write_file`/`edit`; berkas dari shell ikut muncul otomatis setelah O1 merge.
3. Tambahkan catatan ke tabel komparasi 14b.20 di `rencana-14b.md`: "Membuka berkas dari kartu Output (IPC atau endpoint baca) — diputuskan di 14b.20". Ini dikerjakan oleh O2.

## Di luar rencana ini
- Membuka atau mempratinjau berkas dari kartu Output (14b.20).
- Berkas buatan MCP.
- Berkas dari percakapan yang checkpoint-nya sudah kedaluwarsa (retensi 30 hari / 2 GB).

## Verifikasi oleh main chat
- Tiap PR: diff hanya menyentuh berkas irisannya, CI hijau, dan gerbang ada.
- O1: diff backend dibaca sendiri (batas pindai dan izin folder).
- Setelah O1 dan O2 merge: satu percakapan uji (di `WORKS_DATA_DIR` sementara) menjalankan skrip yang membuat `.docx`, lalu kartu Output menampilkannya.
