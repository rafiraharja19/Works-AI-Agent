# Rencana 26.2: aturan dari kartu izin (backend)

Sumber: baris 26.2 di [rencana-fase-25-34.md](rencana-fase-25-34.md), mockup `mockup-fase-25-34.html` tab A1. Irisan 🔒: tinjauan keamanan pemilik sebelum merge.

## Rancangan

- `POST /api/approvals/{id}/rule` (`pattern`, `scope` = `folder` / `everywhere`): validasi semua, simpan aturan allow, lalu setujui kartu lewat jalur resume yang ada (`ask-user-response`, jawaban `approve`, balasan SSE). Bila klaim kartu gagal, aturan dihapus lagi.
- `GET` pada kartu yang sama: saran pola dan pratinjau "Matches" untuk UI 26.4.
- Pola dari kartu berbentuk glob; server mengubahnya menjadi regex berjangkar. `*` tidak boleh melewati pemisah shell (`; | & \n`, redirect, backtick, `$(`).
- Ditolak: `*` saja, kosong, tool di luar `run_shell` / `file` / `mcp_call`, panggilan browser, tulis Google, `move_files` ke luar folder, argumen ber-`secrets`, hard block dan perintah merusak, kartu kedaluwarsa, `args_sha` tidak cocok, pola yang tidak cocok dengan target kartu itu sendiri.
- Rute tidak dimasukkan ke `remote_access.ALLOWED`, jadi semua perangkat remote ditolak sampai `can_approve` ada (27.1).
- Agent tidak mendapat tool baru.

## Keputusan terbuka: penyimpanan cakupan "This folder"

Temuan: `approval_rules` (migrasi 0021) tidak punya kolom folder, dan target `run_shell` hanya teks perintah, bukan folder kerja. Mockup menuntut "run commands matching `npm test*` in `D:\Code\invoices`". Dengan skema sekarang, itu tidak bisa disimpan.

| Opsi | Isi | Akibat |
|---|---|---|
| A (rekomendasi) | Migrasi `0080`: `approval_rules.folder TEXT NOT NULL DEFAULT ''`. Aturan berfolder hanya cocok bila folder kerja atau path target (dinormalisasi, symlink dan `..` diselesaikan) berada di dalamnya. | Aturan lama tidak berubah. Pane yang ada menampilkan pola tanpa folder, jadi folder ditulis juga di `note`. |
| B | Tanpa migrasi: `folder` hanya untuk tool berkas (regex awalan path). `run_shell` dan `mcp_call` hanya `everywhere`. | Mockup A1 tidak bisa dipenuhi untuk perintah shell. |

Menyisipkan folder ke dalam regex `pattern` ditolak: target shell tidak memuat folder, dan mengubah target akan mengubah arti aturan deny yang sudah ada.
